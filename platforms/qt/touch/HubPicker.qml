import QtQuick 2.12
import Lomiri.Components 1.3
import Lomiri.Content 1.3

// Ubuntu Touch's way to hand files between apps, both directions: pick the app
// to save to (Files, Music, ...) or the app to take a recording from.
Rectangle {
    id: hub
    visible: false
    color: theme.palette.normal.background

    property url file
    property bool music: true
    property var request: null
    property var transfer: null
    signal sendFinished()

    function send(file, music) {
        hub.request = null
        hub.file = file
        hub.music = music
        hub.visible = true
    }
    function pick(request) {
        hub.request = request
        hub.music = String(request.acceptedMimeTypes).indexOf("json") < 0
        hub.visible = true
    }
    function finish(paths) {
        hub.visible = false
        hub.transfer = null
        if (hub.request) {
            if (paths.length > 0) hub.request.dialogAccept(paths)
            else hub.request.dialogReject()
            hub.request = null
        } else {
            hub.sendFinished()
        }
    }

    MouseArea { anchors.fill: parent } // the page behind stays still

    Component { id: item; ContentItem {} }

    Loader {
        anchors.fill: parent
        active: hub.visible
        sourceComponent: ContentPeerPicker {
            contentType: hub.music ? ContentType.Music : ContentType.Documents
            handler: hub.request ? ContentHandler.Source : ContentHandler.Destination
            showTitle: true
            onCancelPressed: hub.finish([])
            onPeerSelected: {
                if (hub.request) {
                    peer.selectionType = ContentTransfer.Single
                    hub.transfer = peer.request()
                    return
                }
                var transfer = peer.request()
                transfer.items = [item.createObject(hub, { url: hub.file })]
                transfer.state = ContentTransfer.Charged
                hub.finish([])
            }
        }
    }

    Connections {
        target: hub.transfer
        ignoreUnknownSignals: true
        function onStateChanged() {
            if (!hub.transfer) return
            if (hub.transfer.state === ContentTransfer.Charged) {
                var path = hub.transfer.items.length > 0 ? String(hub.transfer.items[0].url) : ""
                hub.finish(path ? [path] : [])
            } else if (hub.transfer.state === ContentTransfer.Aborted) {
                hub.finish([])
            }
        }
    }
}
