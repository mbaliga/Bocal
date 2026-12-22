import QtQuick 2.12
import QtQuick.Window 2.12
import QtWebChannel 1.0
import QtWebEngine 1.10
import Lomiri.Components 1.3
import Lomiri.Components.Popups 1.3

Window {
    id: window
    visible: true
    width: 412 * pageScale
    height: 860 * pageScale
    title: "Bocal"
    property bool light: false
    color: light ? "#f7f5ee" : "#060607"

    Connections {
        target: host
        function onThemeChanged(light) { window.light = light }
        function onOpenRequested(url) { Qt.openUrlExternally(url) }
    }
    Connections {
        target: exports
        function onReady(file, music) { picker.send(file, music) }
        function onFailed() {
            web.saveDone()
            PopupUtils.open(notice, root)
        }
    }
    // Leaving Bocal stops the sound and the microphone; coming back starts nothing.
    Connections {
        target: Qt.application
        function onStateChanged() {
            if (Qt.application.state === Qt.ApplicationActive) return
            host.receive(JSON.stringify({ name: "keepAwake", on: false }))
            web.runJavaScript("window.__bocalShell && window.__bocalShell.pause()")
        }
    }

    Item {
        id: root
        anchors { fill: parent; bottomMargin: Qt.inputMethod.visible ? Qt.inputMethod.keyboardRectangle.height / Screen.devicePixelRatio : 0 }

        WebEngineView {
            id: web
            anchors.fill: parent
            profile: webProfile
            backgroundColor: window.color
            zoomFactor: pageScale
            settings {
                playbackRequiresUserGesture: false
                errorPageEnabled: false
                pluginsEnabled: false
                showScrollBars: false
                focusOnNavigationEnabled: true
            }
            webChannel: WebChannel { id: channel }
            userScripts: WebEngineScript {
                name: "bocal-host"
                injectionPoint: WebEngineScript.DocumentCreation
                worldId: WebEngineScript.MainWorld
                sourceCode: hostScript
            }
            Component.onCompleted: {
                channel.registerObject("bocal", host)
                url = startPage
            }
            function saveDone() { runJavaScript("window.__bocalShell.saveDone()") }

            // The engine forgets the scale when a page is loaded again.
            onLoadingChanged: if (loadRequest.status === WebEngineLoadRequest.LoadSucceededStatus) zoomFactor = pageScale
            onContextMenuRequested: request.accepted = true
            onNavigationRequested: request.action = String(request.url).indexOf("bocal://app/") === 0
                ? WebEngineNavigationRequest.AcceptRequest : WebEngineNavigationRequest.IgnoreRequest
            // The phone asks its own microphone question when the sound opens.
            onFeaturePermissionRequested: grantFeaturePermission(securityOrigin, feature,
                feature === WebEngineView.MediaAudioCapture && String(securityOrigin).indexOf("bocal://app") === 0)
            onJavaScriptDialogRequested: {
                request.accepted = true
                PopupUtils.open(question, root, { request: request })
            }
            onFileDialogRequested: {
                request.accepted = true
                picker.pick(request)
            }
            onRenderProcessTerminated: if (terminationStatus !== WebEngineView.NormalTerminationStatus) restart.start()
        }
        Timer { id: restart; interval: 500; onTriggered: web.url = startPage }

        HubPicker {
            id: picker
            anchors.fill: parent
            onSendFinished: web.saveDone()
        }
    }

    Component {
        id: question
        Dialog {
            id: dialog
            property var request
            text: request.message
            Button {
                text: i18n.dtr("lomiri-ui-toolkit", "OK")
                color: theme.palette.normal.positive
                onClicked: { dialog.request.dialogAccept(); PopupUtils.close(dialog) }
            }
            Button {
                text: i18n.dtr("lomiri-ui-toolkit", "Cancel")
                onClicked: { dialog.request.dialogReject(); PopupUtils.close(dialog) }
            }
        }
    }
    Component {
        id: notice
        Dialog {
            id: failed
            text: "The file could not be prepared. It is still in Bocal."
            Button { text: "OK"; onClicked: PopupUtils.close(failed) }
        }
    }
}
