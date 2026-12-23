using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace Bocal
{
    static class Program
    {
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);

        [STAThread]
        static void Main()
        {
            // One copy at a time, as on the other platforms.
            using (var only = new Mutex(true, @"Local\com.asoc.bocal", out bool first))
            {
                if (!first)
                {
                    using (var me = Process.GetCurrentProcess())
                        foreach (var other in Process.GetProcessesByName(me.ProcessName))
                            if (other.Id != me.Id && other.SessionId == me.SessionId && other.MainWindowHandle != IntPtr.Zero)
                            {
                                ShowWindow(other.MainWindowHandle, 9); // restore if minimised
                                SetForegroundWindow(other.MainWindowHandle);
                            }
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (!EngineReady()) return;
                Application.Run(new BocalWindow());
                GC.KeepAlive(only);
            }
        }

        /// WebView2 comes with Windows 11 and with Microsoft Edge on Windows 10.
        static bool EngineReady()
        {
            try { return CoreWebView2Environment.GetAvailableBrowserVersionString() != null; }
            catch (WebView2RuntimeNotFoundException) { }
            var answer = MessageBox.Show("Bocal needs Microsoft Edge WebView2, which is missing from this PC.\n\nOpen Microsoft's download page?",
                "Bocal", MessageBoxButtons.OKCancel, MessageBoxIcon.Information);
            if (answer == DialogResult.OK)
                Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/#download") { UseShellExecute = true });
            return false;
        }
    }
}
