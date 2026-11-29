using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

internal static class PatchExeIcon {
  private const ushort RT_ICON = 3;
  private const ushort RT_GROUP_ICON = 14;
  private const ushort LANG_EN_US = 1033;
  private const uint LOAD_LIBRARY_AS_DATAFILE = 0x00000002;

  private delegate bool EnumResNameProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, IntPtr lParam);
  private delegate bool EnumResLangProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, ushort wIDLanguage, IntPtr lParam);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern IntPtr LoadLibraryExW(string lpFileName, IntPtr hFile, uint dwFlags);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool FreeLibrary(IntPtr hModule);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool EnumResourceNamesW(IntPtr hModule, IntPtr lpszType, EnumResNameProc lpEnumFunc, IntPtr lParam);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool EnumResourceLanguagesW(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, EnumResLangProc lpEnumFunc, IntPtr lParam);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern IntPtr BeginUpdateResourceW(string pFileName, bool bDeleteExistingResources);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool UpdateResourceW(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cbData);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool EndUpdateResourceW(IntPtr hUpdate, bool fDiscard);

  private static bool IsIntResource(IntPtr ptr) {
    return ((ulong)ptr.ToInt64() >> 16) == 0;
  }

  private struct ResRef {
    public IntPtr Type;
    public IntPtr NamePtr;
    public string NameStr;
    public ushort Lang;
  }

  private static List<ResRef> CollectExistingIcons(string exePath) {
    var list = new List<ResRef>();
    IntPtr hMod = LoadLibraryExW(exePath, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
    if (hMod == IntPtr.Zero) return list;
    try {
      foreach (ushort resType in new[] { RT_GROUP_ICON, RT_ICON }) {
        IntPtr typePtr = (IntPtr)resType;
        EnumResourceNamesW(hMod, typePtr, (m, t, name, lp) => {
          string nameStr = IsIntResource(name) ? null : Marshal.PtrToStringUni(name);
          EnumResourceLanguagesW(m, t, name, (m2, t2, n2, lang, lp2) => {
            list.Add(new ResRef {
              Type = typePtr,
              NamePtr = IsIntResource(n2) ? n2 : IntPtr.Zero,
              NameStr = nameStr,
              Lang = lang,
            });
            return true;
          }, IntPtr.Zero);
          return true;
        }, IntPtr.Zero);
      }
    } finally {
      FreeLibrary(hMod);
    }
    return list;
  }

  private static int Main(string[] args) {
    if (args.Length < 2) {
      Console.Error.WriteLine("Usage: patch-exe-icon.exe <target.exe> <icon.ico>");
      return 2;
    }
    string exePath = Path.GetFullPath(args[0]);
    string icoPath = Path.GetFullPath(args[1]);
    if (!File.Exists(exePath) || !File.Exists(icoPath)) {
      Console.Error.WriteLine("Missing exe or ico file.");
      return 3;
    }

    byte[] icoBytes = File.ReadAllBytes(icoPath);
    if (icoBytes.Length < 22) {
      Console.Error.WriteLine("Invalid ICO file.");
      return 4;
    }

    ushort reserved = BitConverter.ToUInt16(icoBytes, 0);
    ushort type = BitConverter.ToUInt16(icoBytes, 2);
    ushort count = BitConverter.ToUInt16(icoBytes, 4);
    if (reserved != 0 || type != 1 || count == 0) {
      Console.Error.WriteLine("Unsupported ICO header.");
      return 5;
    }

    var existing = CollectExistingIcons(exePath);
    IntPtr hUpdate = BeginUpdateResourceW(exePath, false);
    if (hUpdate == IntPtr.Zero) {
      Console.Error.WriteLine("BeginUpdateResourceW failed: " + Marshal.GetLastWin32Error());
      return 6;
    }

    bool ok = true;
    try {
      // 1) 删除旧的 Electron RT_GROUP_ICON / RT_ICON 资源，防止旧图标残留优先显示
      foreach (var item in existing) {
        IntPtr namePtr = item.NameStr != null ? Marshal.StringToHGlobalUni(item.NameStr) : item.NamePtr;
        try {
          UpdateResourceW(hUpdate, item.Type, namePtr, item.Lang, null, 0);
        } finally {
          if (item.NameStr != null) Marshal.FreeHGlobal(namePtr);
        }
      }

      // 2) 写入全新多尺寸 RT_ICON (ID 1..count) 与 RT_GROUP_ICON (ID 1)
      byte[] grpDir = new byte[6 + count * 14];
      Buffer.BlockCopy(icoBytes, 0, grpDir, 0, 6);

      for (int i = 0; i < count; i++) {
        int entryOff = 6 + i * 16;
        uint bytesInRes = BitConverter.ToUInt32(icoBytes, entryOff + 8);
        uint imageOffset = BitConverter.ToUInt32(icoBytes, entryOff + 12);
        byte[] imgData = new byte[bytesInRes];
        Buffer.BlockCopy(icoBytes, (int)imageOffset, imgData, 0, (int)bytesInRes);

        ushort iconId = (ushort)(i + 1);
        if (!UpdateResourceW(hUpdate, (IntPtr)RT_ICON, (IntPtr)iconId, LANG_EN_US, imgData, bytesInRes)) {
          Console.Error.WriteLine("UpdateResourceW(RT_ICON) failed: " + Marshal.GetLastWin32Error());
          ok = false;
          break;
        }

        int grpOff = 6 + i * 14;
        Buffer.BlockCopy(icoBytes, entryOff, grpDir, grpOff, 12);
        grpDir[grpOff + 12] = (byte)(iconId & 0xff);
        grpDir[grpOff + 13] = (byte)((iconId >> 8) & 0xff);
      }

      if (ok && !UpdateResourceW(hUpdate, (IntPtr)RT_GROUP_ICON, (IntPtr)1, LANG_EN_US, grpDir, (uint)grpDir.Length)) {
        Console.Error.WriteLine("UpdateResourceW(RT_GROUP_ICON) failed: " + Marshal.GetLastWin32Error());
        ok = false;
      }
    } finally {
      if (!EndUpdateResourceW(hUpdate, !ok)) {
        Console.Error.WriteLine("EndUpdateResourceW failed: " + Marshal.GetLastWin32Error());
        ok = false;
      }
    }

    if (!ok) return 7;
    Console.WriteLine("PATCHED_EXE_ICON_OK count=" + count);
    return 0;
  }
}
