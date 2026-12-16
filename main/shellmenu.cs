// Ripplefold: shows Windows' own right-click menu (the one Explorer shows) for one or more files,
// at the mouse cursor, and runs the chosen command. Compiled once by PowerShell (Add-Type) and cached.
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace RF {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int x; public int y; }

  [StructLayout(LayoutKind.Sequential)]
  public struct CMINVOKECOMMANDINFOEX {
    public int cbSize; public uint fMask; public IntPtr hwnd; public IntPtr lpVerb;
    public IntPtr lpParameters; public IntPtr lpDirectory; public int nShow; public uint dwHotKey;
    public IntPtr hIcon; public IntPtr lpTitle; public IntPtr lpVerbW; public IntPtr lpParametersW;
    public IntPtr lpDirectoryW; public IntPtr lpTitleW; public POINT ptInvoke;
  }

  [ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IShellFolder {
    [PreserveSig] int ParseDisplayName(IntPtr hwnd, IntPtr pbc, IntPtr name, IntPtr eaten, IntPtr ppidl, IntPtr attrs);
    [PreserveSig] int EnumObjects(IntPtr hwnd, int flags, IntPtr ppenum);
    [PreserveSig] int BindToObject(IntPtr pidl, IntPtr pbc, IntPtr riid, IntPtr ppv);
    [PreserveSig] int BindToStorage(IntPtr pidl, IntPtr pbc, IntPtr riid, IntPtr ppv);
    [PreserveSig] int CompareIDs(IntPtr lParam, IntPtr a, IntPtr b);
    [PreserveSig] int CreateViewObject(IntPtr hwnd, IntPtr riid, IntPtr ppv);
    [PreserveSig] int GetAttributesOf(uint cidl, IntPtr apidl, IntPtr rgf);
    [PreserveSig] int GetUIObjectOf(IntPtr hwnd, uint cidl, [MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] IntPtr[] apidl, ref Guid riid, IntPtr rgf, out IntPtr ppv);
    [PreserveSig] int GetDisplayNameOf(IntPtr pidl, uint flags, IntPtr name);
    [PreserveSig] int SetNameOf(IntPtr hwnd, IntPtr pidl, IntPtr name, uint flags, IntPtr ppidl);
  }

  [ComImport, Guid("000214E4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IContextMenu {
    [PreserveSig] int QueryContextMenu(IntPtr hmenu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref CMINVOKECOMMANDINFOEX info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint cch);
  }

  [ComImport, Guid("000214F4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IContextMenu2 {
    [PreserveSig] int QueryContextMenu(IntPtr hmenu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref CMINVOKECOMMANDINFOEX info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint cch);
    [PreserveSig] int HandleMenuMsg(uint msg, IntPtr w, IntPtr l);
  }

  [ComImport, Guid("BCFCE0A0-EC17-11D0-8D10-00A0C90F2719"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IContextMenu3 {
    [PreserveSig] int QueryContextMenu(IntPtr hmenu, uint index, uint first, uint last, uint flags);
    [PreserveSig] int InvokeCommand(ref CMINVOKECOMMANDINFOEX info);
    [PreserveSig] int GetCommandString(UIntPtr cmd, uint type, IntPtr reserved, IntPtr name, uint cch);
    [PreserveSig] int HandleMenuMsg(uint msg, IntPtr w, IntPtr l);
    [PreserveSig] int HandleMenuMsg2(uint msg, IntPtr w, IntPtr l, IntPtr result);
  }

  // Hidden window that owns the menu and forwards the messages submenus (Send to, Open with, 7-Zip…) need.
  class Host : NativeWindow {
    public IContextMenu2 c2; public IContextMenu3 c3;
    public Host() { CreateHandle(new CreateParams()); }
    protected override void WndProc(ref Message m) {
      int msg = m.Msg;
      bool menuMsg = msg == 0x0117 || msg == 0x002B || msg == 0x002C || msg == 0x0120; // INITMENUPOPUP, DRAWITEM, MEASUREITEM, MENUCHAR
      if (menuMsg && c3 != null) {
        IntPtr res = Marshal.AllocHGlobal(IntPtr.Size);
        try {
          Marshal.WriteIntPtr(res, IntPtr.Zero);
          if (c3.HandleMenuMsg2((uint)msg, m.WParam, m.LParam, res) == 0) { m.Result = Marshal.ReadIntPtr(res); return; }
        } finally { Marshal.FreeHGlobal(res); }
      } else if (menuMsg && msg != 0x0120 && c2 != null) {
        if (c2.HandleMenuMsg((uint)msg, m.WParam, m.LParam) == 0) { m.Result = msg == 0x0117 ? IntPtr.Zero : (IntPtr)1; return; }
      }
      base.WndProc(ref m);
    }
  }

  public static class ShellMenu {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string name, IntPtr pbc, out IntPtr pidl, uint sfgao, out uint psfgao);
    [DllImport("shell32.dll")] static extern int SHBindToParent(IntPtr pidl, ref Guid riid, out IntPtr ppv, out IntPtr ppidlLast);
    [DllImport("ole32.dll")] static extern void CoTaskMemFree(IntPtr p);
    [DllImport("user32.dll")] static extern IntPtr CreatePopupMenu();
    [DllImport("user32.dll")] static extern bool DestroyMenu(IntPtr h);
    [DllImport("user32.dll")] static extern int TrackPopupMenuEx(IntPtr h, uint flags, int x, int y, IntPtr hwnd, IntPtr tpm);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);

    const uint CMF_NORMAL = 0, CMF_EXPLORE = 0x4, CMF_EXTENDEDVERBS = 0x100;
    const uint TPM_RETURNCMD = 0x100, TPM_RIGHTBUTTON = 0x2;
    const uint FIRST = 1, LAST = 0x7FFF;

    static bool OwnVisibleWindow(IntPtr except) {
      uint me = (uint)System.Diagnostics.Process.GetCurrentProcess().Id; bool found = false;
      EnumWindows((h, l) => {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == me && h != except && IsWindowVisible(h)) { found = true; return false; }
        return true;
      }, IntPtr.Zero);
      return found;
    }

    // Returns "" when nothing was chosen, otherwise "ok".
    public static string Show(string[] paths, bool extended) {
      if (paths == null || paths.Length == 0) return "";
      Guid IID_IShellFolder = new Guid("000214E6-0000-0000-C000-000000000046");
      Guid IID_IContextMenu = new Guid("000214E4-0000-0000-C000-000000000046");
      IntPtr[] full = new IntPtr[paths.Length], kids = new IntPtr[paths.Length];
      IShellFolder parent = null;
      for (int i = 0; i < paths.Length; i++) {
        uint o;
        if (SHParseDisplayName(paths[i], IntPtr.Zero, out full[i], 0, out o) != 0) throw new Exception("Item not found: " + paths[i]);
        IntPtr pf, last;
        if (SHBindToParent(full[i], ref IID_IShellFolder, out pf, out last) != 0) throw new Exception("Can't reach the folder");
        kids[i] = last;
        if (parent == null) parent = (IShellFolder)Marshal.GetObjectForIUnknown(pf);
        Marshal.Release(pf);
      }
      Host host = new Host();
      IntPtr pcm;
      if (parent.GetUIObjectOf(host.Handle, (uint)kids.Length, kids, ref IID_IContextMenu, IntPtr.Zero, out pcm) != 0) throw new Exception("No menu for this item");
      IContextMenu cm = (IContextMenu)Marshal.GetObjectForIUnknown(pcm);
      Marshal.Release(pcm);
      host.c3 = cm as IContextMenu3; host.c2 = cm as IContextMenu2;
      IntPtr menu = CreatePopupMenu();
      string result = "";
      try {
        cm.QueryContextMenu(menu, 0, FIRST, LAST, CMF_NORMAL | CMF_EXPLORE | (extended ? CMF_EXTENDEDVERBS : 0));
        POINT pt; GetCursorPos(out pt);
        SetForegroundWindow(host.Handle);
        int cmd = TrackPopupMenuEx(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.x, pt.y, host.Handle, IntPtr.Zero);
        PostMessage(host.Handle, 0, IntPtr.Zero, IntPtr.Zero);
        if (cmd >= FIRST) {
          CMINVOKECOMMANDINFOEX ci = new CMINVOKECOMMANDINFOEX();
          ci.cbSize = Marshal.SizeOf(typeof(CMINVOKECOMMANDINFOEX));
          ci.fMask = 0x4000 | 0x20000000; // CMIC_MASK_UNICODE | CMIC_MASK_PTINVOKE
          ci.hwnd = host.Handle;
          ci.lpVerb = (IntPtr)(cmd - FIRST); ci.lpVerbW = (IntPtr)(cmd - FIRST);
          ci.nShow = 1; ci.ptInvoke = pt;
          cm.InvokeCommand(ref ci);
          result = "ok";
          // Dialogs such as Properties live in this process: keep it running while any of them is open.
          for (int i = 0; i < 36000; i++) {
            Application.DoEvents(); Thread.Sleep(50);
            if (i > 60 && !OwnVisibleWindow(host.Handle)) break;
          }
        }
      } finally {
        DestroyMenu(menu);
        foreach (IntPtr p in full) if (p != IntPtr.Zero) CoTaskMemFree(p);
        host.DestroyHandle();
      }
      return result;
    }
  }
}
