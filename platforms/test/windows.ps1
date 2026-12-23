# Is a window of this app with this title on screen? Prints yes or no.
param([string]$Title)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Windows {
  public delegate bool Each(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Each each, IntPtr data);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  public static bool Shown(string title) {
    bool found = false;
    EnumWindows((window, data) => {
      var text = new StringBuilder(256);
      GetWindowText(window, text, 256);
      if (IsWindowVisible(window) && text.ToString() == title) found = true;
      return !found;
    }, IntPtr.Zero);
    return found;
  }
}
"@
if ([Windows]::Shown($Title)) { "yes" } else { "no" }
