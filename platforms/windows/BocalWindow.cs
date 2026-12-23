// Bocal for Windows: one window around the bundled web app. The native end of
// platforms/host/host.js, with the same duties as BocalHost.kt on Android.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Bocal
{
    sealed class BocalWindow : Form
    {
        // ".invalid" is reserved: no such site can exist. Requests to it are
        // answered from the app's folder below and never leave the PC.
        const string Origin = "https://app.bocal.invalid";
        static readonly Color Dark = Color.FromArgb(0x06, 0x06, 0x07), Light = Color.FromArgb(0xF7, 0xF5, 0xEE);
        static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Bocal");
        static readonly string Files = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web"));
        static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".css"] = "text/css; charset=utf-8",
            [".txt"] = "text/plain; charset=utf-8", [".json"] = "application/json", [".svg"] = "image/svg+xml", [".png"] = "image/png",
            [".webp"] = "image/webp", [".jpg"] = "image/jpeg", [".woff2"] = "font/woff2", [".glb"] = "model/gltf-binary",
        };

        readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
        readonly Settings settings = Settings.Load(Path.Combine(Data, "settings.json"));

        public BocalWindow()
        {
            Text = "Bocal";
            using (var icon = typeof(BocalWindow).Assembly.GetManifestResourceStream("bocal.ico")) Icon = new Icon(icon);
            AutoScaleMode = AutoScaleMode.Dpi;
            AutoScaleDimensions = new SizeF(96, 96);
            ClientSize = new Size(1240, 820);
            MinimumSize = new Size(380, 600);
            StartPosition = FormStartPosition.CenterScreen;
            view.DefaultBackgroundColor = BackColor = settings.Light ? Light : Dark;
            Controls.Add(view);
            Load += async (sender, args) =>
            {
                PlaceWindow();
                try { await Open(); }
                catch (Exception error) { Tell("Bocal could not start.", error.Message); Close(); }
            };
            FormClosing += (sender, args) => { KeepAwake(false); RememberPlace(); };
        }

        async System.Threading.Tasks.Task Open()
        {
            // The engine's own errands are off, and no name can be looked up
            // even if something slipped past the checks below.
            var options = new CoreWebView2EnvironmentOptions
            {
                AdditionalBrowserArguments = "--disable-background-networking --disable-component-update --disable-domain-reliability"
                    + " --host-resolver-rules=\"MAP * ~NOTFOUND\" --autoplay-policy=no-user-gesture-required"
                    + " --disable-features=msSmartScreenProtection",
                AreBrowserExtensionsEnabled = false,
                ScrollBarStyle = CoreWebView2ScrollbarStyle.FluentOverlay,
                IsCustomCrashReportingEnabled = true, // crash dumps stay in the folder and are not sent
            };
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "WebView2"), options);
            await view.EnsureCoreWebView2Async(environment);
            var core = view.CoreWebView2;

            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;
            core.Settings.IsReputationCheckingRequired = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.IsZoomControlEnabled = false;

            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (sender, args) => args.Response = Answer(environment, args.Request);
            core.NavigationStarting += (sender, args) => args.Cancel = !IsOwn(args.Uri);
            core.NewWindowRequested += (sender, args) => args.Handled = true;
            core.DownloadStarting += (sender, args) => args.Cancel = true;
            core.PermissionRequested += AskForMicrophone;
            core.ScriptDialogOpening += Confirm;
            core.WebMessageReceived += (sender, args) => { if (IsOwn(args.Source)) Receive(args.TryGetWebMessageAsString()); };
            core.ProcessFailed += (sender, args) =>
            {
                KeepAwake(false);
                if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Navigate(Origin + "/index.html");
                else if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                    BeginInvoke(new Action(() => { Tell("Bocal had to close.", "Its web engine stopped. Your practice history is safe: open Bocal again."); Close(); }));
            };

            using (var script = new StreamReader(typeof(BocalWindow).Assembly.GetManifestResourceStream("host.js")))
                await core.AddScriptToExecuteOnDocumentCreatedAsync(script.ReadToEnd());
            core.Navigate(Origin + "/index.html");
            view.Focus();
        }

        static bool IsOwn(string address) => address != null && address.StartsWith(Origin + "/", StringComparison.Ordinal);

        /// The app's own files, or a refusal. Nothing else is ever fetched.
        static CoreWebView2WebResourceResponse Answer(CoreWebView2Environment environment, CoreWebView2WebResourceRequest request)
        {
            if (IsOwn(request.Uri) && request.Method == "GET")
            {
                var path = Path.GetFullPath(Path.Combine(Files, Uri.UnescapeDataString(new Uri(request.Uri).AbsolutePath).TrimStart('/').Replace('/', '\\')));
                if (path.StartsWith(Files + "\\", StringComparison.OrdinalIgnoreCase) && File.Exists(path))
                {
                    var type = Types.TryGetValue(Path.GetExtension(path), out var known) ? known : "application/octet-stream";
                    return environment.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(path)), 200, "OK",
                        "Content-Type: " + type + "\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store");
                }
                return environment.CreateWebResourceResponse(null, 404, "Not Found", "");
            }
            return environment.CreateWebResourceResponse(null, 403, "Refused", "");
        }

        void AskForMicrophone(object sender, CoreWebView2PermissionRequestedEventArgs args)
        {
            args.Handled = true;
            args.SavesInProfile = false;
            if (args.PermissionKind != CoreWebView2PermissionKind.Microphone || !IsOwn(args.Uri)) { args.State = CoreWebView2PermissionState.Deny; return; }
            if (settings.Microphone) { args.State = CoreWebView2PermissionState.Allow; return; }
            // Windows has no question of its own for apps like this one, so
            // Bocal asks once, at the first tap on a button that listens.
            var deferral = args.GetDeferral();
            BeginInvoke(new Action(() =>
            {
                var yes = MessageBox.Show(this, "Let Bocal use the microphone?\n\nIt listens only while the tuner or a recording is on. Nothing you play leaves this PC.",
                    "Bocal", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
                if (yes) { settings.Microphone = true; settings.Save(); }
                args.State = yes ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                deferral.Complete();
            }));
        }

        void Confirm(object sender, CoreWebView2ScriptDialogOpeningEventArgs args)
        {
            var deferral = args.GetDeferral();
            BeginInvoke(new Action(() =>
            {
                var question = args.Kind == CoreWebView2ScriptDialogKind.Confirm;
                var answer = MessageBox.Show(this, args.Message, "Bocal", question ? MessageBoxButtons.OKCancel : MessageBoxButtons.OK,
                    question ? MessageBoxIcon.Question : MessageBoxIcon.None, question ? MessageBoxDefaultButton.Button2 : MessageBoxDefaultButton.Button1);
                if (answer == DialogResult.OK) args.Accept();
                deferral.Complete();
            }));
        }

        void Receive(string text)
        {
            var message = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(text);
            object Value(string name) => message.TryGetValue(name, out var value) ? value : null;
            switch (Value("name") as string)
            {
                case "theme":
                    settings.Light = Value("theme") as string == "light";
                    settings.Save();
                    view.DefaultBackgroundColor = BackColor = settings.Light ? Light : Dark;
                    PaintTitleBar();
                    break;
                case "keepAwake":
                    KeepAwake(Value("on") is bool on && on);
                    break;
                case "save":
                    // After this event returns: the engine must not wait inside a dialog.
                    var file = Path.GetFileName(Value("file") as string ?? "");
                    var base64 = Value("base64") as string ?? "";
                    BeginInvoke(new Action(() => Save(file, base64)));
                    break;
                case "open":
                    if (Uri.TryCreate(Value("url") as string, UriKind.Absolute, out var url) && (url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp))
                        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
                        catch (Exception error) { Tell("No browser could open this link.", error.Message); }
                    break;
            }
        }

        async void Save(string name, string base64)
        {
            try
            {
                if (name.Length == 0) name = "bocal-download";
                // With its type named, the file keeps its ending when it is given another name.
                var ending = Path.GetExtension(name).TrimStart('.');
                var kind = ending.Length > 0 ? ending.ToUpperInvariant() + " file (*." + ending + ")|*." + ending + "|" : "";
                using (var dialog = new SaveFileDialog { Title = "Save", FileName = name, DefaultExt = ending, Filter = kind + "All files (*.*)|*.*", OverwritePrompt = true, RestoreDirectory = true })
                {
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        // Written beside the target first, so a failed save never harms an older file.
                        var part = dialog.FileName + ".part";
                        try
                        {
                            File.WriteAllBytes(part, Convert.FromBase64String(base64));
                            if (File.Exists(dialog.FileName)) File.Replace(part, dialog.FileName, null);
                            else File.Move(part, dialog.FileName);
                        }
                        catch (Exception error)
                        {
                            try { File.Delete(part); } catch (IOException) { }
                            Tell("The file could not be saved.", error.Message + "\nIt is still in Bocal.");
                        }
                    }
                }
            }
            finally { if (view.CoreWebView2 != null) await view.CoreWebView2.ExecuteScriptAsync("window.__bocalShell.saveDone()"); }
        }

        void Tell(string what, string why) => MessageBox.Show(this, what + "\n\n" + why, "Bocal", MessageBoxButtons.OK, MessageBoxIcon.Warning);

        // ---- the screen and the window ------------------------------------

        [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint state);
        static void KeepAwake(bool on) => SetThreadExecutionState(on ? 0x80000003u : 0x80000000u); // display and system, until changed

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
        void PaintTitleBar()
        {
            var dark = settings.Light ? 0 : 1;
            DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); // ignored by systems without it
            var colour = ColorTranslator.ToWin32(settings.Light ? Light : Dark);
            DwmSetWindowAttribute(Handle, 35, ref colour, sizeof(int)); // Windows 11
        }
        protected override void OnHandleCreated(EventArgs args)
        {
            base.OnHandleCreated(args);
            PaintTitleBar();
        }

        void PlaceWindow()
        {
            var place = new Rectangle(settings.X, settings.Y, settings.Width, settings.Height);
            foreach (var screen in Screen.AllScreens)
                if (place.Width >= MinimumSize.Width && screen.WorkingArea.IntersectsWith(place) && place.Top >= screen.WorkingArea.Top) { Bounds = place; break; }
            var room = Screen.FromControl(this).WorkingArea;
            if (Width > room.Width || Height > room.Height) Bounds = Rectangle.Intersect(Bounds, room);
            if (settings.Maximised) WindowState = FormWindowState.Maximized;
        }
        void RememberPlace()
        {
            var place = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            (settings.X, settings.Y, settings.Width, settings.Height) = (place.X, place.Y, place.Width, place.Height);
            settings.Maximised = WindowState == FormWindowState.Maximized;
            settings.Save();
        }
    }

    /// The few things the window itself remembers. Practice data lives in the page's storage.
    public sealed class Settings
    {
        string path;
        public bool Light { get; set; }
        public bool Microphone { get; set; }
        public bool Maximised { get; set; }
        public int X { get; set; }
        public int Y { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }

        public static Settings Load(string path)
        {
            Settings settings = null;
            try { settings = new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(path)); }
            catch (Exception) { /* first run, or unreadable: start fresh */ }
            settings = settings ?? new Settings();
            settings.path = path;
            return settings;
        }
        public void Save()
        {
            try { Directory.CreateDirectory(Path.GetDirectoryName(path)); File.WriteAllText(path, new JavaScriptSerializer().Serialize(this)); }
            catch (IOException) { /* a convenience only */ }
            catch (UnauthorizedAccessException) { }
        }
    }
}
