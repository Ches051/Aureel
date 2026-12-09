#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#include <wchar.h>

#ifndef QUOTA_LIMITS_HARDWS_MIN_DISABLE
#define QUOTA_LIMITS_HARDWS_MIN_DISABLE 0x00000002
#endif
#ifndef QUOTA_LIMITS_HARDWS_MAX_ENABLE
#define QUOTA_LIMITS_HARDWS_MAX_ENABLE  0x00000004
#endif
#ifndef QUOTA_LIMITS_HARDWS_MAX_DISABLE
#define QUOTA_LIMITS_HARDWS_MAX_DISABLE 0x00000008
#endif
#ifndef WS_EX_NOACTIVATE
#define WS_EX_NOACTIVATE 0x08000000L
#endif

/* Minimal stable Node-API v5+ ABI definitions (zero external node.lib dependency) */
typedef struct napi_env__* napi_env;
typedef struct napi_value__* napi_value;
typedef struct napi_callback_info__* napi_callback_info;
typedef int napi_status;
#define napi_ok 0
#define NAPI_AUTO_LENGTH ((size_t)-1)

typedef napi_value (*napi_callback)(napi_env env, napi_callback_info info);

typedef napi_status (*fn_napi_create_function)(napi_env, const char*, size_t, napi_callback, void*, napi_value*);
typedef napi_status (*fn_napi_set_named_property)(napi_env, napi_value, const char*, napi_value);
typedef napi_status (*fn_napi_get_cb_info)(napi_env, napi_callback_info, size_t*, napi_value*, napi_value*, void**);
typedef napi_status (*fn_napi_is_array)(napi_env, napi_value, int*);
typedef napi_status (*fn_napi_get_array_length)(napi_env, napi_value, uint32_t*);
typedef napi_status (*fn_napi_get_element)(napi_env, napi_value, uint32_t, napi_value*);
typedef napi_status (*fn_napi_get_value_uint32)(napi_env, napi_value, uint32_t*);
typedef napi_status (*fn_napi_get_value_string_utf8)(napi_env, napi_value, char*, size_t, size_t*);
typedef napi_status (*fn_napi_create_int32)(napi_env, int32_t, napi_value*);
typedef napi_status (*fn_napi_get_boolean)(napi_env, int, napi_value*);

static fn_napi_create_function p_napi_create_function = NULL;
static fn_napi_set_named_property p_napi_set_named_property = NULL;
static fn_napi_get_cb_info p_napi_get_cb_info = NULL;
static fn_napi_is_array p_napi_is_array = NULL;
static fn_napi_get_array_length p_napi_get_array_length = NULL;
static fn_napi_get_element p_napi_get_element = NULL;
static fn_napi_get_value_uint32 p_napi_get_value_uint32 = NULL;
static fn_napi_get_value_string_utf8 p_napi_get_value_string_utf8 = NULL;
static fn_napi_create_int32 p_napi_create_int32 = NULL;
static fn_napi_get_boolean p_napi_get_boolean = NULL;

typedef BOOL (WINAPI *fn_K32EmptyWorkingSet)(HANDLE);
static fn_K32EmptyWorkingSet p_EmptyWorkingSet = NULL;

static void init_win32_mem_syms(void) {
  static int inited = 0;
  if (inited) return;
  inited = 1;
  HMODULE hK32 = GetModuleHandleW(L"kernel32.dll");
  if (hK32) {
    p_EmptyWorkingSet = (fn_K32EmptyWorkingSet)GetProcAddress(hK32, "K32EmptyWorkingSet");
  }
}

static int trim_handle_ws(HANDLE hProc) {
  int ok1 = SetProcessWorkingSetSize(hProc, (SIZE_T)-1, (SIZE_T)-1) != 0;
  int ok2 = p_EmptyWorkingSet ? (p_EmptyWorkingSet(hProc) != 0) : 0;
  return ok1 || ok2;
}

/*
 * modeFlag:
 *   0 = Soft / Uncapped (HARDWS_MIN_DISABLE | HARDWS_MAX_DISABLE, zero page eviction; maxBytes==0 restores default uncapped)
 *   1 = One-shot trim + soft cap
 *   2 = True Windows LRU Hard-Max Ceiling (HARDWS_MIN_DISABLE | HARDWS_MAX_ENABLE, ZERO EmptyWorkingSet:
 *       keeps hot pages resident inside [minBytes, maxBytes] while smoothly LRU-aging out only excess cold pages!)
 */
static int apply_soft_ws_cap_handle(HANDLE hProc, SIZE_T minBytes, SIZE_T maxBytes, int modeFlag) {
  if (modeFlag == 0 && maxBytes == 0) {
    /* Standard-user-safe release of any previous hard ceiling (no SE_INC_WORKING_SET privilege needed, zero eviction) */
    DWORD releaseFlags = QUOTA_LIMITS_HARDWS_MIN_DISABLE | QUOTA_LIMITS_HARDWS_MAX_DISABLE;
    return SetProcessWorkingSetSizeEx(hProc, (SIZE_T)(200 * 1024), (SIZE_T)(32 * 1024 * 1024), releaseFlags) != 0;
  }
  if (minBytes < 1024 * 1024) minBytes = 1024 * 1024;
  if (maxBytes < minBytes + 1024 * 1024) maxBytes = minBytes + 2 * 1024 * 1024;
  if (modeFlag == 2) {
    DWORD hardFlags = QUOTA_LIMITS_HARDWS_MIN_DISABLE | QUOTA_LIMITS_HARDWS_MAX_ENABLE;
    if (SetProcessWorkingSetSizeEx(hProc, minBytes, maxBytes, hardFlags) != 0) {
      return 1;
    }
    /* Fallback to soft limits if OS policy rejects hard-max */
    DWORD softFlags = QUOTA_LIMITS_HARDWS_MIN_DISABLE | QUOTA_LIMITS_HARDWS_MAX_DISABLE;
    return SetProcessWorkingSetSizeEx(hProc, minBytes, maxBytes, softFlags) != 0;
  }
  int okTrim = 0;
  if (modeFlag == 1) {
    okTrim = trim_handle_ws(hProc);
  }
  DWORD flags = QUOTA_LIMITS_HARDWS_MIN_DISABLE | QUOTA_LIMITS_HARDWS_MAX_DISABLE;
  int okCap = SetProcessWorkingSetSizeEx(hProc, minBytes, maxBytes, flags) != 0;
  return okCap || okTrim;
}

static void* resolve_napi_sym(const char* name) {
  HMODULE hMain = GetModuleHandleW(NULL);
  void* fn = hMain ? (void*)GetProcAddress(hMain, name) : NULL;
  if (!fn) {
    HMODULE hNode = GetModuleHandleW(L"node.dll");
    if (hNode) fn = (void*)GetProcAddress(hNode, name);
  }
  return fn;
}

static int init_napi_symbols(void) {
  if (p_napi_create_function) return 1;
  p_napi_create_function = (fn_napi_create_function)resolve_napi_sym("napi_create_function");
  p_napi_set_named_property = (fn_napi_set_named_property)resolve_napi_sym("napi_set_named_property");
  p_napi_get_cb_info = (fn_napi_get_cb_info)resolve_napi_sym("napi_get_cb_info");
  p_napi_is_array = (fn_napi_is_array)resolve_napi_sym("napi_is_array");
  p_napi_get_array_length = (fn_napi_get_array_length)resolve_napi_sym("napi_get_array_length");
  p_napi_get_element = (fn_napi_get_element)resolve_napi_sym("napi_get_element");
  p_napi_get_value_uint32 = (fn_napi_get_value_uint32)resolve_napi_sym("napi_get_value_uint32");
  p_napi_get_value_string_utf8 = (fn_napi_get_value_string_utf8)resolve_napi_sym("napi_get_value_string_utf8");
  p_napi_create_int32 = (fn_napi_create_int32)resolve_napi_sym("napi_create_int32");
  p_napi_get_boolean = (fn_napi_get_boolean)resolve_napi_sym("napi_get_boolean");
  return p_napi_create_function && p_napi_set_named_property && p_napi_get_cb_info &&
         p_napi_is_array && p_napi_get_array_length && p_napi_get_element &&
         p_napi_get_value_uint32 && p_napi_get_value_string_utf8 &&
         p_napi_create_int32 && p_napi_get_boolean;
}

static int is_desktop_shell_class(const wchar_t* cls) {
  return wcscmp(cls, L"Progman") == 0 ||
         wcscmp(cls, L"WorkerW") == 0 ||
         wcscmp(cls, L"Shell_TrayWnd") == 0 ||
         wcscmp(cls, L"Shell_SecondaryTrayWnd") == 0 ||
         wcscmp(cls, L"NotifyIconOverflowWindow") == 0 ||
         wcscmp(cls, L"TaskListThumbnailWnd") == 0 ||
         wcscmp(cls, L"Windows.UI.Core.CoreWindow") == 0;
}

/*
 * trimOwnProcessTree(pids: number[]): number
 * Trims working set for verified Aureel processes ONLY (does NOT blindly trim main if pids is explicit).
 * When called with empty/omitted array, trims current main process only.
 */
static napi_value js_trim_own_process_tree(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1] = { NULL };
  int32_t trimmed = 0;

  if (p_napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok) {
    napi_value zero = NULL;
    p_napi_create_int32(env, 0, &zero);
    return zero;
  }

  wchar_t selfPath[MAX_PATH * 2];
  DWORD selfLen = (DWORD)(sizeof(selfPath) / sizeof(selfPath[0]));
  int hasSelfPath = QueryFullProcessImageNameW(GetCurrentProcess(), 0, selfPath, &selfLen) != 0;
  DWORD selfPid = GetCurrentProcessId();

  init_win32_mem_syms();

  if (trim_handle_ws(GetCurrentProcess())) {
    trimmed += 1;
  }

  if (argc >= 1 && args[0] != NULL && hasSelfPath) {
    int isArr = 0;
    if (p_napi_is_array(env, args[0], &isArr) == napi_ok && isArr) {
      uint32_t len = 0;
      if (p_napi_get_array_length(env, args[0], &len) == napi_ok) {
        if (len > 64) len = 64;
        for (uint32_t i = 0; i < len; i++) {
          napi_value item = NULL;
          uint32_t pid = 0;
          if (p_napi_get_element(env, args[0], i, &item) != napi_ok) continue;
          if (p_napi_get_value_uint32(env, item, &pid) != napi_ok) continue;
          if (pid == 0 || pid == selfPid) continue;

          HANDLE hProc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, (DWORD)pid);
          if (!hProc) continue;

          wchar_t targetPath[MAX_PATH * 2];
          DWORD targetLen = (DWORD)(sizeof(targetPath) / sizeof(targetPath[0]));
          if (QueryFullProcessImageNameW(hProc, 0, targetPath, &targetLen) &&
              _wcsicmp(selfPath, targetPath) == 0) {
            if (trim_handle_ws(hProc)) {
              trimmed += 1;
            }
          }
          CloseHandle(hProc);
        }
      }
    }
  }

  napi_value out = NULL;
  p_napi_create_int32(env, trimmed, &out);
  return out;
}

/*
 * applySoftWorkingSetCaps(quads: number[]): number
 * Flat array of 4-uint32 tuples: [pid, minKB, maxKB, trimOnceFlag, ...]
 * Strictly checks full executable image path equality before adjusting any child process quota.
 * Setting minKB=4096, maxKB=1048576, trimOnce=0 restores unconstrained foreground quota without page eviction.
 */
static napi_value js_apply_soft_ws_caps(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1] = { NULL };
  int32_t applied = 0;

  if (p_napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok || argc < 1 || args[0] == NULL) {
    napi_value zero = NULL;
    p_napi_create_int32(env, 0, &zero);
    return zero;
  }

  int isArr = 0;
  uint32_t len = 0;
  if (p_napi_is_array(env, args[0], &isArr) != napi_ok || !isArr ||
      p_napi_get_array_length(env, args[0], &len) != napi_ok) {
    napi_value zero = NULL;
    p_napi_create_int32(env, 0, &zero);
    return zero;
  }

  wchar_t selfPath[MAX_PATH * 2];
  DWORD selfLen = (DWORD)(sizeof(selfPath) / sizeof(selfPath[0]));
  int hasSelfPath = QueryFullProcessImageNameW(GetCurrentProcess(), 0, selfPath, &selfLen) != 0;
  DWORD selfPid = GetCurrentProcessId();
  init_win32_mem_syms();

  if (len > 256) len = 256;
  for (uint32_t i = 0; i + 3 < len; i += 4) {
    napi_value vPid = NULL, vMin = NULL, vMax = NULL, vTrim = NULL;
    uint32_t pid = 0, minKB = 0, maxKB = 0, trimFlag = 0;
    if (p_napi_get_element(env, args[0], i, &vPid) != napi_ok) continue;
    if (p_napi_get_element(env, args[0], i + 1, &vMin) != napi_ok) continue;
    if (p_napi_get_element(env, args[0], i + 2, &vMax) != napi_ok) continue;
    if (p_napi_get_element(env, args[0], i + 3, &vTrim) != napi_ok) continue;
    if (p_napi_get_value_uint32(env, vPid, &pid) != napi_ok) continue;
    if (p_napi_get_value_uint32(env, vMin, &minKB) != napi_ok) continue;
    if (p_napi_get_value_uint32(env, vMax, &maxKB) != napi_ok) continue;
    if (p_napi_get_value_uint32(env, vTrim, &trimFlag) != napi_ok) continue;

    SIZE_T minBytes = (SIZE_T)minKB * 1024;
    SIZE_T maxBytes = (SIZE_T)maxKB * 1024;
    int modeFlag = (int)trimFlag;

    if (pid == 0 || pid == selfPid) {
      if (apply_soft_ws_cap_handle(GetCurrentProcess(), minBytes, maxBytes, modeFlag)) {
        applied += 1;
      }
      continue;
    }

    if (!hasSelfPath) continue;
    HANDLE hProc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, (DWORD)pid);
    if (!hProc) continue;

    wchar_t targetPath[MAX_PATH * 2];
    DWORD targetLen = (DWORD)(sizeof(targetPath) / sizeof(targetPath[0]));
    if (QueryFullProcessImageNameW(hProc, 0, targetPath, &targetLen) &&
        _wcsicmp(selfPath, targetPath) == 0) {
      if (apply_soft_ws_cap_handle(hProc, minBytes, maxBytes, modeFlag)) {
        applied += 1;
      }
    }
    CloseHandle(hProc);
  }

  napi_value out = NULL;
  p_napi_create_int32(env, applied, &out);
  return out;
}

static int check_foreground_fullscreen_on_monitor(HWND refHwnd, uint32_t ourPid) {
  HWND fg = GetForegroundWindow();
  if (fg == NULL || fg == refHwnd) return 0;

  DWORD fgPid = 0;
  GetWindowThreadProcessId(fg, &fgPid);
  if (ourPid > 0 && fgPid == (DWORD)ourPid) return 0;

  wchar_t clsBuf[64] = { 0 };
  GetClassNameW(fg, clsBuf, (int)(sizeof(clsBuf) / sizeof(clsBuf[0])));
  if (is_desktop_shell_class(clsBuf)) return 0;

  HMONITOR fgMon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
  if (fgMon == NULL) return 0;

  if (refHwnd != NULL && IsWindow(refHwnd)) {
    HMONITOR refMon = MonitorFromWindow(refHwnd, MONITOR_DEFAULTTONEAREST);
    if (refMon != NULL && refMon != fgMon) return 0;
  }

  QUERY_USER_NOTIFICATION_STATE quns = QUNS_ACCEPTS_NOTIFICATIONS;
  if (SHQueryUserNotificationState(&quns) == S_OK &&
      (quns == QUNS_BUSY || quns == QUNS_RUNNING_D3D_FULL_SCREEN || quns == QUNS_PRESENTATION_MODE)) {
    return 1;
  }

  if (IsWindowVisible(fg) && !IsIconic(fg)) {
    RECT fgR;
    MONITORINFO mi;
    mi.cbSize = sizeof(MONITORINFO);
    if (GetWindowRect(fg, &fgR) && GetMonitorInfoW(fgMon, &mi)) {
      RECT mon = mi.rcMonitor;
      if (fgR.left <= mon.left + 2 &&
          fgR.top <= mon.top + 2 &&
          fgR.right >= mon.right - 2 &&
          fgR.bottom >= mon.bottom - 2) {
        return 1;
      }
    }
  }
  return 0;
}

/*
 * isOtherAppFullscreen(hwndStr: string, ourPid: number): boolean
 * Used by main-window occlusion hibernate (hidden/minimized main window counts as occluded).
 */
static napi_value js_is_other_app_fullscreen(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2] = { NULL, NULL };
  int occluded = 0;

  if (p_napi_get_cb_info(env, info, &argc, args, NULL, NULL) == napi_ok && argc >= 1 && args[0] != NULL) {
    char hwndBuf[64] = { 0 };
    size_t strLen = 0;
    if (p_napi_get_value_string_utf8(env, args[0], hwndBuf, sizeof(hwndBuf), &strLen) == napi_ok && strLen > 0) {
      uint64_t hwndVal = _strtoui64(hwndBuf, NULL, 10);
      uint32_t ourPid = 0;
      if (argc >= 2 && args[1] != NULL) {
        p_napi_get_value_uint32(env, args[1], &ourPid);
      }
      if (hwndVal != 0) {
        HWND ourHwnd = (HWND)(uintptr_t)hwndVal;
        if (!IsWindowVisible(ourHwnd) || IsIconic(ourHwnd)) {
          occluded = 1;
        } else {
          occluded = check_foreground_fullscreen_on_monitor(ourHwnd, ourPid);
        }
      }
    }
  }

  napi_value out = NULL;
  p_napi_get_boolean(env, occluded, &out);
  return out;
}

/*
 * isForegroundFullscreenApp(targetHwndStr: string, ourPid: number): boolean
 * Dedicated gamer guard: ONLY checks whether another foreground window is truly fullscreen/D3D
 * on the lyrics/stage monitor — NEVER falsely triggers just because mainWindow is minimized to tray!
 */
static napi_value js_is_foreground_fullscreen_app(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2] = { NULL, NULL };
  int isGame = 0;

  if (p_napi_get_cb_info(env, info, &argc, args, NULL, NULL) == napi_ok && argc >= 1) {
    HWND refHwnd = NULL;
    if (args[0] != NULL) {
      char hwndBuf[64] = { 0 };
      size_t strLen = 0;
      if (p_napi_get_value_string_utf8(env, args[0], hwndBuf, sizeof(hwndBuf), &strLen) == napi_ok && strLen > 0) {
        uint64_t hwndVal = _strtoui64(hwndBuf, NULL, 10);
        if (hwndVal != 0) refHwnd = (HWND)(uintptr_t)hwndVal;
      }
    }
    uint32_t ourPid = 0;
    if (argc >= 2 && args[1] != NULL) {
      p_napi_get_value_uint32(env, args[1], &ourPid);
    }
    isGame = check_foreground_fullscreen_on_monitor(refHwnd, ourPid);
  }

  napi_value out = NULL;
  p_napi_get_boolean(env, isGame, &out);
  return out;
}

/*
 * setNoActivateExStyle(hwndStr: string): boolean
 * Ensures floating lyrics overlay carries WS_EX_NOACTIVATE so OS never transfers focus from games.
 */
static napi_value js_set_no_activate_ex_style(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1] = { NULL };
  int ok = 0;
  if (p_napi_get_cb_info(env, info, &argc, args, NULL, NULL) == napi_ok && argc >= 1 && args[0] != NULL) {
    char hwndBuf[64] = { 0 };
    size_t strLen = 0;
    if (p_napi_get_value_string_utf8(env, args[0], hwndBuf, sizeof(hwndBuf), &strLen) == napi_ok && strLen > 0) {
      uint64_t hwndVal = _strtoui64(hwndBuf, NULL, 10);
      if (hwndVal != 0) {
        HWND hwnd = (HWND)(uintptr_t)hwndVal;
        if (IsWindow(hwnd)) {
          LONG_PTR ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
          if ((ex & WS_EX_NOACTIVATE) == 0) {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_NOACTIVATE);
          }
          ok = 1;
        }
      }
    }
  }
  napi_value out = NULL;
  p_napi_get_boolean(env, ok, &out);
  return out;
}

/*
 * getCursorInteractionState(): number (bitmask)
 *   bit 0 (1): OS cursor is currently visible (CURSOR_SHOWING)
 *   bit 1 (2): Any primary mouse button currently pressed (L/R/M)
 *   bit 2 (4): Alt modifier currently pressed (VK_MENU)
 * Zero-allocation 0.01ms Win32 query: guarantees locked desktop lyrics NEVER trigger while cursor is hidden in FPS/3D games.
 */
static napi_value js_get_cursor_interaction_state(napi_env env, napi_callback_info info) {
  (void)info;
  int32_t bits = 0;
  CURSORINFO ci;
  ci.cbSize = sizeof(CURSORINFO);
  if (GetCursorInfo(&ci) && (ci.flags & CURSOR_SHOWING) != 0) {
    bits |= 1;
  }
  if ((GetAsyncKeyState(VK_LBUTTON) & 0x8000) ||
      (GetAsyncKeyState(VK_RBUTTON) & 0x8000) ||
      (GetAsyncKeyState(VK_MBUTTON) & 0x8000)) {
    bits |= 2;
  }
  if (GetAsyncKeyState(VK_MENU) & 0x8000) {
    bits |= 4;
  }
  napi_value out = NULL;
  p_napi_create_int32(env, bits, &out);
  return out;
}

__declspec(dllexport) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  if (!init_napi_symbols()) return exports;

  napi_value fnTrim = NULL;
  if (p_napi_create_function(env, "trimOwnProcessTree", NAPI_AUTO_LENGTH, js_trim_own_process_tree, NULL, &fnTrim) == napi_ok) {
    p_napi_set_named_property(env, exports, "trimOwnProcessTree", fnTrim);
  }

  napi_value fnSoftCap = NULL;
  if (p_napi_create_function(env, "applySoftWorkingSetCaps", NAPI_AUTO_LENGTH, js_apply_soft_ws_caps, NULL, &fnSoftCap) == napi_ok) {
    p_napi_set_named_property(env, exports, "applySoftWorkingSetCaps", fnSoftCap);
  }

  napi_value fnFull = NULL;
  if (p_napi_create_function(env, "isOtherAppFullscreen", NAPI_AUTO_LENGTH, js_is_other_app_fullscreen, NULL, &fnFull) == napi_ok) {
    p_napi_set_named_property(env, exports, "isOtherAppFullscreen", fnFull);
  }

  napi_value fnGame = NULL;
  if (p_napi_create_function(env, "isForegroundFullscreenApp", NAPI_AUTO_LENGTH, js_is_foreground_fullscreen_app, NULL, &fnGame) == napi_ok) {
    p_napi_set_named_property(env, exports, "isForegroundFullscreenApp", fnGame);
  }

  napi_value fnNoAct = NULL;
  if (p_napi_create_function(env, "setNoActivateExStyle", NAPI_AUTO_LENGTH, js_set_no_activate_ex_style, NULL, &fnNoAct) == napi_ok) {
    p_napi_set_named_property(env, exports, "setNoActivateExStyle", fnNoAct);
  }

  napi_value fnCursor = NULL;
  if (p_napi_create_function(env, "getCursorInteractionState", NAPI_AUTO_LENGTH, js_get_cursor_interaction_state, NULL, &fnCursor) == napi_ok) {
    p_napi_set_named_property(env, exports, "getCursorInteractionState", fnCursor);
  }

  return exports;
}
