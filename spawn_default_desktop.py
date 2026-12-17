"""Spawn live_agent.py attached to Windows WinSta0\\Default desktop and stream stdout/stderr."""
from __future__ import annotations

import ctypes
import subprocess
import sys
from ctypes import wintypes
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


class STARTUPINFOW(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("lpReserved", wintypes.LPWSTR),
        ("lpDesktop", wintypes.LPWSTR),
        ("lpTitle", wintypes.LPWSTR),
        ("dwX", wintypes.DWORD),
        ("dwY", wintypes.DWORD),
        ("dwXSize", wintypes.DWORD),
        ("dwYSize", wintypes.DWORD),
        ("dwXCountChars", wintypes.DWORD),
        ("dwYCountChars", wintypes.DWORD),
        ("dwFillAttribute", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("wShowWindow", wintypes.WORD),
        ("cbReserved2", wintypes.WORD),
        ("lpReserved2", ctypes.c_char_p),
        ("hStdInput", wintypes.HANDLE),
        ("hStdOutput", wintypes.HANDLE),
        ("hStdError", wintypes.HANDLE),
    ]


class PROCESS_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("hProcess", wintypes.HANDLE),
        ("hThread", wintypes.HANDLE),
        ("dwProcessId", wintypes.DWORD),
        ("dwThreadId", wintypes.DWORD),
    ]


class SECURITY_ATTRIBUTES(ctypes.Structure):
    _fields_ = [
        ("nLength", wintypes.DWORD),
        ("lpSecurityDescriptor", ctypes.c_void_p),
        ("bInheritHandle", wintypes.BOOL),
    ]


def _bind_winapi():
    u32 = ctypes.WinDLL("user32", use_last_error=True)
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)

    u32.OpenDesktopW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    u32.OpenDesktopW.restype = wintypes.HANDLE
    u32.SetThreadDesktop.argtypes = [wintypes.HANDLE]
    u32.SetThreadDesktop.restype = wintypes.BOOL
    u32.CloseDesktop.argtypes = [wintypes.HANDLE]
    u32.CloseDesktop.restype = wintypes.BOOL

    k32.CreatePipe.argtypes = [
        ctypes.POINTER(wintypes.HANDLE),
        ctypes.POINTER(wintypes.HANDLE),
        ctypes.POINTER(SECURITY_ATTRIBUTES),
        wintypes.DWORD,
    ]
    k32.CreatePipe.restype = wintypes.BOOL
    k32.SetHandleInformation.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD]
    k32.SetHandleInformation.restype = wintypes.BOOL
    k32.GetStdHandle.argtypes = [wintypes.DWORD]
    k32.GetStdHandle.restype = wintypes.HANDLE
    k32.CreateProcessW.argtypes = [
        wintypes.LPCWSTR,
        wintypes.LPWSTR,
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.BOOL,
        wintypes.DWORD,
        ctypes.c_void_p,
        wintypes.LPCWSTR,
        ctypes.POINTER(STARTUPINFOW),
        ctypes.POINTER(PROCESS_INFORMATION),
    ]
    k32.CreateProcessW.restype = wintypes.BOOL
    k32.ReadFile.argtypes = [
        wintypes.HANDLE,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
        ctypes.c_void_p,
    ]
    k32.ReadFile.restype = wintypes.BOOL
    k32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    k32.WaitForSingleObject.restype = wintypes.DWORD
    k32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    k32.GetExitCodeProcess.restype = wintypes.BOOL
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    k32.CloseHandle.restype = wintypes.BOOL
    return u32, k32


def run_on_default_desktop(agent_args: list[str], script_path: str | None = None) -> int:
    u32, k32 = _bind_winapi()

    h_default = u32.OpenDesktopW("Default", 0, False, 0x01FF)
    if h_default:
        u32.SetThreadDesktop(h_default)

    sa = SECURITY_ATTRIBUTES()
    sa.nLength = ctypes.sizeof(sa)
    sa.bInheritHandle = True
    sa.lpSecurityDescriptor = None

    h_read = wintypes.HANDLE()
    h_write = wintypes.HANDLE()
    if not k32.CreatePipe(ctypes.byref(h_read), ctypes.byref(h_write), ctypes.byref(sa), 0):
        if h_default:
            u32.CloseDesktop(h_default)
        raise RuntimeError(f"CreatePipe failed (err={ctypes.get_last_error()})")
    k32.SetHandleInformation(h_read, 1, 0)

    si = STARTUPINFOW()
    si.cb = ctypes.sizeof(si)
    si.lpDesktop = "Default"
    si.dwFlags = 0x00000100  # STARTF_USESTDHANDLES
    si.hStdOutput = h_write
    si.hStdError = h_write
    si.hStdInput = k32.GetStdHandle(wintypes.DWORD(-10 & 0xFFFFFFFF))

    pi = PROCESS_INFORMATION()
    base = Path(__file__).resolve().parent
    venv_py = base / ".venv" / "Scripts" / "python.exe"
    py_exe = str(venv_py) if venv_py.exists() else sys.executable
    script = script_path or str(base / "live_agent.py")
    cmd_str = subprocess.list2cmdline([py_exe, "-u", script] + agent_args)
    cmd_buf = ctypes.create_unicode_buffer(cmd_str)

    # CREATE_NO_WINDOW = 0x08000000 so it doesn't pop a console on top of the browser
    res = k32.CreateProcessW(
        None, cmd_buf, None, None, True, 0x08000000, None, str(base), ctypes.byref(si), ctypes.byref(pi)
    )
    k32.CloseHandle(h_write)

    if not res:
        err = ctypes.get_last_error()
        k32.CloseHandle(h_read)
        if h_default:
            u32.CloseDesktop(h_default)
        raise RuntimeError(f"CreateProcessW on Default desktop failed (err={err})")

    buf = (ctypes.c_char * 4096)()
    bytes_read = wintypes.DWORD()
    try:
        while True:
            ok = k32.ReadFile(h_read, buf, 4096, ctypes.byref(bytes_read), None)
            if not ok or bytes_read.value == 0:
                break
            chunk = bytes(buf[: bytes_read.value]).decode("utf-8", errors="replace")
            sys.stdout.write(chunk)
            sys.stdout.flush()
    finally:
        k32.WaitForSingleObject(pi.hProcess, 10000)
        exit_code = wintypes.DWORD(0)
        k32.GetExitCodeProcess(pi.hProcess, ctypes.byref(exit_code))
        k32.CloseHandle(h_read)
        k32.CloseHandle(pi.hProcess)
        k32.CloseHandle(pi.hThread)
        if h_default:
            u32.CloseDesktop(h_default)

    return int(exit_code.value)


if __name__ == "__main__":
    args = sys.argv[1:]
    custom_script = None
    if len(args) >= 2 and args[0] == "--script":
        custom_script = args[1]
        args = args[2:]
    sys.exit(run_on_default_desktop(args, script_path=custom_script))
