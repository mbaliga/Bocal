// What the Linux and Ubuntu Touch apps share: serving the bundled files,
// refusing everything else, and the native end of platforms/host/host.js.
// Builds with Qt 5.15 (Ubuntu Touch) and Qt 6 (Linux desktops).
#pragma once

#include <QByteArray>
#include <QObject>
#include <QString>
#include <QUrl>
#include <QVariant>
#include <QWebEngineUrlRequestInterceptor>
#include <QWebEngineUrlSchemeHandler>

class QDBusPendingCallWatcher;

namespace bocal {

inline constexpr char kScheme[] = "bocal";
QUrl startPage();
bool isOwnPage(const QUrl &url);

/// Both before the application object exists.
void registerScheme();
void applyEngineFlags();

/// qwebchannel.js and host.js, to run before the page's own scripts.
QString hostScript();

/// bocal://app/... from one folder, read-only.
class BundledFiles : public QWebEngineUrlSchemeHandler {
    Q_OBJECT
public:
    explicit BundledFiles(const QString &folder, QObject *parent = nullptr);
    void requestStarted(QWebEngineUrlRequestJob *job) override;

private:
    const QString m_root;
};

/// Nothing but the app's own files, whatever a page asks for.
class NoNetwork : public QWebEngineUrlRequestInterceptor {
    Q_OBJECT
public:
    using QWebEngineUrlRequestInterceptor::QWebEngineUrlRequestInterceptor;
    void interceptRequest(QWebEngineUrlRequestInfo &info) override;
};

/// Holds the screen on through the system's own service. Released by the
/// system itself if the app ends.
class KeepAwake : public QObject {
    Q_OBJECT
public:
    enum class Service { Desktop, UbuntuTouch };
    explicit KeepAwake(Service service, QObject *parent = nullptr);
    void set(bool on);

private:
    void step();
    const Service m_service;
    bool m_wanted = false;
    bool m_busy = false;
    bool m_held = false;
    QVariant m_cookie;
};

/// The object the page's bridge talks to. One entry point, one JSON message.
class Host : public QObject {
    Q_OBJECT
public:
    explicit Host(KeepAwake::Service service, QObject *parent = nullptr);
    Q_INVOKABLE void receive(const QString &text);
    void releaseScreen() { m_keepAwake.set(false); }

Q_SIGNALS:
    void themeChanged(bool light);
    void saveRequested(const QString &file, const QString &mime, const QByteArray &bytes);
    void openRequested(const QUrl &url);

private:
    KeepAwake m_keepAwake;
};

} // namespace bocal
