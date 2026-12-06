using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class PatchExeIcon {
  private const ushort RT_ICON = 3;
  private const ushort RT_GROUP_ICON = 14;
  private const ushort RT_VERSION = 16;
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

  private static List<ResRef> CollectExistingResources(string exePath) {
    var list = new List<ResRef>();
    IntPtr hMod = LoadLibraryExW(exePath, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
    if (hMod == IntPtr.Zero) return list;
    try {
      foreach (ushort resType in new[] { RT_GROUP_ICON, RT_ICON, RT_VERSION }) {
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

  private static void Pad4(MemoryStream ms) {
    while ((ms.Position & 3) != 0) ms.WriteByte(0);
  }

  private static void WriteUnicodeZ(BinaryWriter bw, string s) {
    byte[] bytes = Encoding.Unicode.GetBytes(s ?? string.Empty);
    bw.Write(bytes);
    bw.Write((ushort)0);
  }

  private static void PatchLength(MemoryStream ms) {
    long end = ms.Position;
    ms.Position = 0;
    ms.WriteByte((byte)(end & 0xff));
    ms.WriteByte((byte)((end >> 8) & 0xff));
    ms.Position = end;
  }

  private static byte[] BuildStringEntry(string key, string value) {
    string safeVal = value ?? string.Empty;
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms, Encoding.Unicode, true)) {
      bw.Write((ushort)0);
      // Microsoft VS_VERSIONINFO 规范：文本 String 节点的 wValueLength 单位为 WCHAR（含末尾空字符）
      bw.Write((ushort)(safeVal.Length + 1));
      bw.Write((ushort)1);
      WriteUnicodeZ(bw, key);
      Pad4(ms);
      WriteUnicodeZ(bw, safeVal);
      PatchLength(ms);
      return ms.ToArray();
    }
  }

  private static byte[] BuildStringTable(string langCodePage, List<KeyValuePair<string, string>> entries) {
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms, Encoding.Unicode, true)) {
      bw.Write((ushort)0);
      bw.Write((ushort)0);
      bw.Write((ushort)1);
      WriteUnicodeZ(bw, langCodePage);
      foreach (var kv in entries) {
        Pad4(ms);
        bw.Write(BuildStringEntry(kv.Key, kv.Value));
      }
      PatchLength(ms);
      return ms.ToArray();
    }
  }

  private static byte[] BuildStringFileInfo(byte[] stringTable) {
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms, Encoding.Unicode, true)) {
      bw.Write((ushort)0);
      bw.Write((ushort)0);
      bw.Write((ushort)1);
      WriteUnicodeZ(bw, "StringFileInfo");
      Pad4(ms);
      bw.Write(stringTable);
      PatchLength(ms);
      return ms.ToArray();
    }
  }

  private static byte[] BuildVarFileInfo(ushort lang, ushort codePage) {
    byte[] varEntry;
    using (var vms = new MemoryStream())
    using (var vbw = new BinaryWriter(vms, Encoding.Unicode, true)) {
      vbw.Write((ushort)0);
      vbw.Write((ushort)4);
      vbw.Write((ushort)0);
      WriteUnicodeZ(vbw, "Translation");
      Pad4(vms);
      vbw.Write(lang);
      vbw.Write(codePage);
      PatchLength(vms);
      varEntry = vms.ToArray();
    }
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms, Encoding.Unicode, true)) {
      bw.Write((ushort)0);
      bw.Write((ushort)0);
      bw.Write((ushort)1);
      WriteUnicodeZ(bw, "VarFileInfo");
      Pad4(ms);
      bw.Write(varEntry);
      PatchLength(ms);
      return ms.ToArray();
    }
  }

  private static ushort[] ParseQuadVersion(string raw) {
    var nums = new ushort[4];
    string[] parts = (raw ?? "1.0.0.0").Split('.');
    for (int i = 0; i < 4 && i < parts.Length; i++) {
      ushort v;
      if (ushort.TryParse(parts[i], out v)) nums[i] = v;
    }
    return nums;
  }

  private static byte[] BuildVersionInfoResource(
    string versionStr,
    string fileDescription,
    string productName,
    string companyName,
    string originalFilename
  ) {
    ushort[] q = ParseQuadVersion(versionStr);
    string quadStr = string.Format("{0}.{1}.{2}.{3}", q[0], q[1], q[2], q[3]);
    string prodVerStr = string.IsNullOrWhiteSpace(versionStr) ? quadStr : versionStr.Trim();
    string internalName = Path.GetFileNameWithoutExtension(originalFilename);

    var entries = new List<KeyValuePair<string, string>> {
      new KeyValuePair<string, string>("CompanyName", companyName),
      new KeyValuePair<string, string>("FileDescription", fileDescription),
      new KeyValuePair<string, string>("FileVersion", quadStr),
      new KeyValuePair<string, string>("InternalName", internalName),
      new KeyValuePair<string, string>("LegalCopyright", "Copyright (c) " + companyName),
      new KeyValuePair<string, string>("OriginalFilename", originalFilename),
      new KeyValuePair<string, string>("ProductName", productName),
      new KeyValuePair<string, string>("ProductVersion", prodVerStr),
    };

    byte[] stringFileInfo = BuildStringFileInfo(BuildStringTable("040904b0", entries));
    byte[] varFileInfo = BuildVarFileInfo(0x0409, 0x04b0);

    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms, Encoding.Unicode, true)) {
      bw.Write((ushort)0);
      bw.Write((ushort)52); // sizeof(VS_FIXEDFILEINFO)
      bw.Write((ushort)0);  // binary
      WriteUnicodeZ(bw, "VS_VERSION_INFO");
      Pad4(ms);

      // VS_FIXEDFILEINFO (52 bytes)
      bw.Write(0xFEEF04BDu);
      bw.Write(0x00010000u);
      bw.Write(((uint)q[0] << 16) | q[1]);
      bw.Write(((uint)q[2] << 16) | q[3]);
      bw.Write(((uint)q[0] << 16) | q[1]);
      bw.Write(((uint)q[2] << 16) | q[3]);
      bw.Write(0x0000003Fu);
      bw.Write(0x00000000u);
      bw.Write(0x00040004u); // VOS_NT_WINDOWS32
      bw.Write(0x00000001u); // VFT_APP
      bw.Write(0x00000000u);
      bw.Write(0x00000000u);
      bw.Write(0x00000000u);

      Pad4(ms);
      bw.Write(stringFileInfo);
      Pad4(ms);
      bw.Write(varFileInfo);
      PatchLength(ms);
      return ms.ToArray();
    }
  }

  private static int Main(string[] args) {
    if (args.Length < 2) {
      Console.Error.WriteLine("Usage: patch-exe-icon.exe <target.exe> <icon.ico> [version] [fileDesc] [productName] [companyName] [originalFilename]");
      return 2;
    }
    string exePath = Path.GetFullPath(args[0]);
    string icoPath = Path.GetFullPath(args[1]);
    string versionStr = args.Length >= 3 && !string.IsNullOrWhiteSpace(args[2]) ? args[2].Trim() : "1.1.0";
    string fileDesc = args.Length >= 4 && !string.IsNullOrWhiteSpace(args[3]) ? args[3].Trim() : "Aureel";
    string productName = args.Length >= 5 && !string.IsNullOrWhiteSpace(args[4]) ? args[4].Trim() : "Aureel";
    string companyName = args.Length >= 6 && !string.IsNullOrWhiteSpace(args[5]) ? args[5].Trim() : "Aureel";
    string origName = args.Length >= 7 && !string.IsNullOrWhiteSpace(args[6]) ? args[6].Trim() : Path.GetFileName(exePath);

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

    byte[] verBytes = BuildVersionInfoResource(versionStr, fileDesc, productName, companyName, origName);
    var existing = CollectExistingResources(exePath);
    IntPtr hUpdate = BeginUpdateResourceW(exePath, false);
    if (hUpdate == IntPtr.Zero) {
      Console.Error.WriteLine("BeginUpdateResourceW failed: " + Marshal.GetLastWin32Error());
      return 6;
    }

    bool ok = true;
    try {
      // 1) 删除旧的 Electron RT_GROUP_ICON / RT_ICON / RT_VERSION 资源，彻底消除老图标与任务管理器显示 Electron 的残留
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

      // 3) 写入全新 RT_VERSION (VS_VERSION_INFO, ID=1, LANG=1033)
      if (ok && !UpdateResourceW(hUpdate, (IntPtr)RT_VERSION, (IntPtr)1, LANG_EN_US, verBytes, (uint)verBytes.Length)) {
        Console.Error.WriteLine("UpdateResourceW(RT_VERSION) failed: " + Marshal.GetLastWin32Error());
        ok = false;
      }
    } finally {
      if (!EndUpdateResourceW(hUpdate, !ok)) {
        Console.Error.WriteLine("EndUpdateResourceW failed: " + Marshal.GetLastWin32Error());
        ok = false;
      }
    }

    if (!ok) return 7;
    var fvi = FileVersionInfo.GetVersionInfo(exePath);
    if (!string.Equals(fvi.FileDescription, fileDesc, StringComparison.Ordinal)) {
      Console.Error.WriteLine("Verify RT_VERSION failed: got FileDescription=" + (fvi.FileDescription ?? "<null>"));
      return 8;
    }
    Console.WriteLine("PATCHED_EXE_RESOURCES_OK icons=" + count + " desc=" + fvi.FileDescription + " product=" + fvi.ProductName + " ver=" + fvi.ProductVersion);
    return 0;
  }
}
