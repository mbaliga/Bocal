package com.bocal.music.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.net.Uri
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import com.bocal.music.BuildConfig
import com.bocal.music.webViewMeetsFloor
import com.bocal.music.widget.BocalWidgets
import com.bocal.music.widget.HostOpenRequests

/**
 * Shared standalone bundle, local HTTPS origin, no network fallback.
 * [openRequests] carries the workspace a home-screen widget was tapped for.
 */
@Composable
@SuppressLint("SetJavaScriptEnabled")
fun WebAppScreen(openRequests: HostOpenRequests = remember { HostOpenRequests() }) {
    val context = LocalContext.current
    val activity = context as Activity

    // Below MIN_WEBVIEW_MAJOR, the standalone bundle throws a SyntaxError on
    // its first script tag instead of rendering (see WebViewFloor.kt) -- so
    // check before creating a WebView at all, not after it fails to load.
    // `webViewCheckGeneration` re-runs the check without recreating the
    // Activity, for the update screen's "Try again" button.
    var webViewCheckGeneration by remember { mutableIntStateOf(0) }
    val detectedWebViewVersion = remember(webViewCheckGeneration) { currentWebViewVersionName(context) }
    if (!webViewMeetsFloor(detectedWebViewVersion)) {
        WebViewUpdateScreen(
            detectedVersion = detectedWebViewVersion,
            onTryAgain = { webViewCheckGeneration += 1 },
        )
        return
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    var renderGeneration by remember { mutableIntStateOf(0) }
    var pendingMicRequest by remember { mutableStateOf<PermissionRequest?>(null) }
    var pendingFileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    val fileSaver = remember(activity) { BocalFileSaver(activity) }
    val saveLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        fileSaver.complete(it.resultCode, it.data?.data)
    }
    DisposableEffect(fileSaver) { onDispose { fileSaver.close() } }
    // A widget tap while Bocal is open: tell the page to take the request now.
    // On a cold start the page takes it by itself once it has mounted.
    DisposableEffect(openRequests) {
        openRequests.onRequest = {
            activity.runOnUiThread {
                webViewRef?.evaluateJavascript("window.dispatchEvent(new Event('bocal:host-open'))", null)
            }
        }
        onDispose { openRequests.onRequest = null }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> {
                    activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    // The system microphone prompt pauses the activity for a moment.
                    // That is not the user leaving the app, and telling the page so
                    // makes the tuner cancel the very request the prompt is answering,
                    // so the first "Allow" started nothing. Skip the pause while a
                    // microphone request is waiting on the prompt.
                    if (pendingMicRequest == null) {
                        webViewRef?.let { webView ->
                            webView.evaluateJavascript("window.dispatchEvent(new Event('bocal:host-pause'))", null)
                            webView.onPause()
                        }
                    }
                }
                Lifecycle.Event.ON_RESUME -> webViewRef?.onResume()
                else -> {}
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val micLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = pendingMicRequest
        pendingMicRequest = null
        if (request != null) {
            if (granted && webViewRef != null && isBocalOrigin(request.origin)) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            else request.deny()
        }
    }
    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        callback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
    }
    BackHandler {
        val webView = webViewRef
        if (webView == null) {
            activity.finish()
        } else {
            webView.evaluateJavascript(
                """
                (() => {
                  // The page steps back itself: close a dialog, else return
                  // to Tune from another workspace. Only on Tune with
                  // nothing open does it say false, and the app closes.
                  if (typeof window.bocalBack === 'function') return window.bocalBack() === true;
                  const hadOverlay = Boolean(document.querySelector('.experience-overlay, .onboarding-overlay, .download-overlay'));
                  if (hadOverlay) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
                  return hadOverlay;
                })()
                """.trimIndent(),
            ) { handled ->
                if (handled != "true") activity.runOnUiThread { activity.finish() }
            }
        }
    }
    val loader = remember {
        WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context)).build()
    }
    key(renderGeneration) {
        AndroidView(
            modifier = Modifier.fillMaxSize().background(Color(0xFF060607))
                .windowInsetsPadding(WindowInsets.systemBars).semantics { contentDescription = "Bocal" },
            factory = { webContext ->
                WebView(webContext).apply {
                    // Without explicit MATCH_PARENT params, Compose's AndroidView gives the
                    // WebView WRAP_CONTENT height, and a WRAP_CONTENT WebView lays the page
                    // out with a forced layout height of 0: vh/dvh and media-query heights
                    // read 0, a portrait phone matches the short-landscape rules, and the
                    // nav and onboarding collapse. fillMaxSize still decides the real size.
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    webViewRef = this
                    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
                    setBackgroundColor(android.graphics.Color.rgb(6, 6, 7))
                    settings.javaScriptEnabled = true
                    addJavascriptInterface(BocalHost(
                        activity = activity,
                        rootView = this,
                        requestFileSave = { name, mime, bytes ->
                            fileSaver.request(name, mime, bytes) { intent -> saveLauncher.launch(intent) }
                        },
                        publishWidgets = { json -> BocalWidgets.publish(activity, json) },
                        nextOpenRequest = openRequests::take,
                    ), "bocalHost")
                    setDownloadListener { _, _, _, _, _ ->
                        android.widget.Toast.makeText(context, "Use the recording's Export button to save this file.", android.widget.Toast.LENGTH_LONG).show()
                    }
                    settings.domStorageEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    @Suppress("DEPRECATION")
                    run {
                        settings.allowFileAccessFromFileURLs = false
                        settings.allowUniversalAccessFromFileURLs = false
                    }
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    settings.mediaPlaybackRequiresUserGesture = true
                    webViewClient = LocalAssetWebViewClient(loader) { renderGeneration += 1 }
                    webChromeClient = object : WebChromeClient() {
                        override fun onPermissionRequest(request: PermissionRequest) {
                            if (!isBocalOrigin(request.origin) || !request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) || pendingMicRequest != null) {
                                request.deny()
                                return
                            }
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                            } else {
                                pendingMicRequest = request
                                micLauncher.launch(Manifest.permission.RECORD_AUDIO)
                            }
                        }
                        override fun onPermissionRequestCanceled(request: PermissionRequest) {
                            if (pendingMicRequest === request) pendingMicRequest = null
                        }
                        override fun onShowFileChooser(view: WebView?, filePathCallback: ValueCallback<Array<Uri>>?, fileChooserParams: FileChooserParams?): Boolean {
                            pendingFileCallback?.onReceiveValue(null)
                            pendingFileCallback = filePathCallback
                            val accepted = fileChooserParams?.acceptTypes.orEmpty().filter { it.isNotBlank() && it != "*/*" }
                            // A copied .json file often has no type of its own, and the picker
                            // would grey it out. Show every file; the page checks what it gets.
                            val mimeType = if (accepted.any { it.contains("json") }) "*/*" else accepted.firstOrNull() ?: "audio/*"
                            try { fileLauncher.launch(mimeType) }
                            catch (_: Exception) { pendingFileCallback?.onReceiveValue(null); pendingFileCallback = null }
                            return true
                        }
                    }
                    loadUrl("https://appassets.androidplatform.net/assets/www/app.html")
                }
            },
            update = {},
            onRelease = {
                if (webViewRef === it) webViewRef = null
                pendingMicRequest?.deny()
                pendingMicRequest = null
                pendingFileCallback?.onReceiveValue(null)
                pendingFileCallback = null
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                it.removeJavascriptInterface("bocalHost")
                it.stopLoading()
                it.destroy()
            },
        )
    }
}

internal fun isBocalOrigin(uri: Uri): Boolean = uri.scheme == "https" &&
    uri.host == "appassets.androidplatform.net" && (uri.port == -1 || uri.port == 443) && uri.userInfo == null

/**
 * The installed WebView provider's version, or null if there isn't one or
 * it can't be read. Wrapped in a try/catch: querying the provider package
 * is a real IPC call and a misconfigured system (no WebView provider at
 * all) can throw rather than simply returning null.
 */
internal fun currentWebViewVersionName(context: android.content.Context): String? =
    try {
        WebViewCompat.getCurrentWebViewPackage(context)?.versionName
    } catch (_: Exception) {
        null
    }
