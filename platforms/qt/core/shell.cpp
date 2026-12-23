#include "shell.h"

#include <QCoreApplication>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusPendingCallWatcher>
#include <QDBusPendingReply>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QHash>
#include <QJsonDocument>
#include <QJsonObject>
#include <QWebEngineUrlRequestInfo>
#include <QWebEngineUrlRequestJob>
#include <QWebEngineUrlScheme>

static void initResources() { Q_INIT_RESOURCE(host); }

namespace bocal {

QUrl startPage() { return QUrl(QStringLiteral("bocal://app/index.html")); }

bool isOwnPage(const QUrl &url)
{
    return url.scheme() == QLatin1String(kScheme) && url.host() == QLatin1String("app");
}

void registerScheme()
{
    // Secure: the microphone is offered to secure pages only. CORS: the page's
    // module scripts are loaded that way.
    QWebEngineUrlScheme scheme(kScheme);
    scheme.setSyntax(QWebEngineUrlScheme::Syntax::Host);
    scheme.setFlags(QWebEngineUrlScheme::SecureScheme | QWebEngineUrlScheme::CorsEnabled);
    QWebEngineUrlScheme::registerScheme(scheme);
}

void applyEngineFlags()
{
    // The engine's own errands are off, and no name can be looked up even if
    // something slipped past the content policy and NoNetwork.
    QByteArray flags = qgetenv("QTWEBENGINE_CHROMIUM_FLAGS");
    flags += " --disable-background-networking --disable-component-update --disable-domain-reliability"
             " --host-resolver-rules=\"MAP * ~NOTFOUND\" --autoplay-policy=no-user-gesture-required"
             " --enable-features=OverlayScrollbar";
    qputenv("QTWEBENGINE_CHROMIUM_FLAGS", flags.trimmed());
}

QString hostScript()
{
    initResources();
    QString source;
    for (const char *name : {":/qtwebchannel/qwebchannel.js", ":/bocal/host.js"}) {
        QFile file(QString::fromLatin1(name));
        if (!file.open(QIODevice::ReadOnly)) qFatal("Bocal: %s is missing from this build", name);
        source += QString::fromUtf8(file.readAll()) + QLatin1Char('\n');
    }
    return source;
}

// ---- files ----------------------------------------------------------------

BundledFiles::BundledFiles(const QString &folder, QObject *parent)
    : QWebEngineUrlSchemeHandler(parent), m_root(QFileInfo(folder).canonicalFilePath())
{
    if (m_root.isEmpty()) qFatal("Bocal: the app's files are missing from %s", qPrintable(folder));
}

static QByteArray typeOf(const QString &suffix)
{
    static const QHash<QString, QByteArray> types{
        {QStringLiteral("html"), "text/html"},       {QStringLiteral("js"), "text/javascript"},
        {QStringLiteral("css"), "text/css"},         {QStringLiteral("txt"), "text/plain"},
        {QStringLiteral("json"), "application/json"}, {QStringLiteral("svg"), "image/svg+xml"},
        {QStringLiteral("png"), "image/png"},        {QStringLiteral("webp"), "image/webp"},
        {QStringLiteral("jpg"), "image/jpeg"},       {QStringLiteral("woff2"), "font/woff2"},
        {QStringLiteral("glb"), "model/gltf-binary"},
    };
    return types.value(suffix.toLower(), "application/octet-stream");
}

void BundledFiles::requestStarted(QWebEngineUrlRequestJob *job)
{
    const QUrl url = job->requestUrl();
    if (job->requestMethod() != "GET") return job->fail(QWebEngineUrlRequestJob::RequestDenied);
    if (!isOwnPage(url)) return job->fail(QWebEngineUrlRequestJob::UrlInvalid);

    const QString path = QFileInfo(m_root + url.path(QUrl::FullyDecoded)).canonicalFilePath();
    if (!path.startsWith(m_root + QLatin1Char('/')) || !QFileInfo(path).isFile())
        return job->fail(QWebEngineUrlRequestJob::UrlNotFound);

    auto *file = new QFile(path, job);
    if (!file->open(QIODevice::ReadOnly)) return job->fail(QWebEngineUrlRequestJob::RequestFailed);
    job->reply(typeOf(QFileInfo(path).suffix()), file);
}

void NoNetwork::interceptRequest(QWebEngineUrlRequestInfo &info)
{
    const QString scheme = info.requestUrl().scheme();
    if (scheme != QLatin1String(kScheme) && scheme != QLatin1String("blob") && scheme != QLatin1String("data"))
        info.block(true);
}

// ---- the screen -----------------------------------------------------------

KeepAwake::KeepAwake(Service service, QObject *parent) : QObject(parent), m_service(service) {}

void KeepAwake::set(bool on)
{
    m_wanted = on;
    step();
}

void KeepAwake::step()
{
    if (m_busy || m_wanted == m_held) return;
    const bool touch = m_service == Service::UbuntuTouch;
    const QDBusConnection bus = touch ? QDBusConnection::systemBus() : QDBusConnection::sessionBus();
    const auto call = [touch](const char *phone, const char *desktop) {
        return touch ? QDBusMessage::createMethodCall(QStringLiteral("com.canonical.Unity.Screen"), QStringLiteral("/com/canonical/Unity/Screen"),
                                                      QStringLiteral("com.canonical.Unity.Screen"), QLatin1String(phone))
                     : QDBusMessage::createMethodCall(QStringLiteral("org.freedesktop.ScreenSaver"), QStringLiteral("/org/freedesktop/ScreenSaver"),
                                                      QStringLiteral("org.freedesktop.ScreenSaver"), QLatin1String(desktop));
    };

    if (!m_wanted) {
        QDBusMessage release = call("removeDisplayOnRequest", "UnInhibit");
        release << m_cookie;
        bus.send(release);
        m_held = false;
        return;
    }
    QDBusMessage hold = call("keepDisplayOn", "Inhibit");
    if (!touch) hold << QStringLiteral("Bocal") << QStringLiteral("Practising");
    m_busy = true;
    auto *watcher = new QDBusPendingCallWatcher(bus.asyncCall(hold), this);
    connect(watcher, &QDBusPendingCallWatcher::finished, this, [this](QDBusPendingCallWatcher *done) {
        done->deleteLater();
        m_busy = false;
        const QDBusMessage reply = done->reply();
        if (reply.type() == QDBusMessage::ReplyMessage && !reply.arguments().isEmpty()) {
            m_cookie = reply.arguments().constFirst();
            m_held = true;
        } else {
            // A desktop without the service: the page's request simply has no effect.
            qWarning("Bocal: the screen can't be held on here (%s)", qPrintable(done->error().message()));
            m_wanted = false;
        }
        step();
    });
}

// ---- the bridge -----------------------------------------------------------

Host::Host(KeepAwake::Service service, QObject *parent) : QObject(parent), m_keepAwake(service) {}

void Host::receive(const QString &text)
{
    const QJsonObject message = QJsonDocument::fromJson(text.toUtf8()).object();
    const QString name = message.value(QLatin1String("name")).toString();
    if (name == QLatin1String("theme")) {
        Q_EMIT themeChanged(message.value(QLatin1String("theme")).toString() == QLatin1String("light"));
    } else if (name == QLatin1String("keepAwake")) {
        m_keepAwake.set(message.value(QLatin1String("on")).toBool());
    } else if (name == QLatin1String("save")) {
        // host.js has cleaned the name; a path is still never taken from the page.
        const QString file = QFileInfo(message.value(QLatin1String("file")).toString()).fileName();
        Q_EMIT saveRequested(file.isEmpty() ? QStringLiteral("bocal-download") : file, message.value(QLatin1String("mime")).toString(),
                             QByteArray::fromBase64(message.value(QLatin1String("base64")).toString().toLatin1()));
    } else if (name == QLatin1String("open")) {
        const QUrl url(message.value(QLatin1String("url")).toString(), QUrl::StrictMode);
        if (url.isValid() && (url.scheme() == QLatin1String("https") || url.scheme() == QLatin1String("http"))) Q_EMIT openRequested(url);
    }
}

} // namespace bocal
