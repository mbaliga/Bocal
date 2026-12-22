// Bocal for Ubuntu Touch: one full-screen view around the bundled web app.
#include "../core/shell.h"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QUrl>
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickWebEngineProfile>
#include <QStandardPaths>
#include <QtWebEngine>

/// Exports wait in the app's cache folder until the app the person picks has
/// taken them. The folder is emptied at the next start.
class Exports : public QObject {
    Q_OBJECT
public:
    Exports() : m_folder(QStandardPaths::writableLocation(QStandardPaths::CacheLocation) + QStringLiteral("/exports"))
    {
        QDir(m_folder).removeRecursively();
    }
public Q_SLOTS:
    void write(const QString &name, const QString &mime, const QByteArray &bytes)
    {
        QFile file(QDir(m_folder).filePath(name));
        if (QDir().mkpath(m_folder) && file.open(QIODevice::WriteOnly) && file.write(bytes) == bytes.size() && file.flush())
            Q_EMIT ready(QUrl::fromLocalFile(file.fileName()), mime.startsWith(QLatin1String("audio/")) && !name.endsWith(QLatin1String(".mid")));
        else
            Q_EMIT failed();
    }
Q_SIGNALS:
    void ready(const QUrl &file, bool music);
    void failed();

private:
    const QString m_folder;
};

int main(int argc, char *argv[])
{
    bocal::registerScheme();
    bocal::applyEngineFlags();
    QGuiApplication::setAttribute(Qt::AA_ShareOpenGLContexts);
    QtWebEngine::initialize();
    QGuiApplication app(argc, argv);
    // The confined app may write only to folders with its own click name.
    QGuiApplication::setApplicationName(QStringLiteral(BOCAL_CLICK_ID));
    QGuiApplication::setApplicationVersion(QStringLiteral(BOCAL_VERSION));

    // A named profile keeps the practice history and takes between runs.
    QQuickWebEngineProfile profile;
    profile.setStorageName(QStringLiteral("bocal"));
    profile.setOffTheRecord(false);
    profile.setHttpCacheType(QQuickWebEngineProfile::MemoryHttpCache);
    bocal::NoNetwork noNetwork;
    profile.setUrlRequestInterceptor(&noNetwork);
    bocal::BundledFiles files(QCoreApplication::applicationDirPath() + QStringLiteral("/web"));
    profile.installUrlSchemeHandler(bocal::kScheme, &files);

    bocal::Host host(bocal::KeepAwake::Service::UbuntuTouch);
    Exports exports;
    QObject::connect(&host, &bocal::Host::saveRequested, &exports, &Exports::write, Qt::QueuedConnection);

    // One grid unit is 8 px on a plain screen, so this is the phone's own scale.
    bool known = false;
    const double unit = qEnvironmentVariable("GRID_UNIT_PX").toDouble(&known);

    QQmlApplicationEngine engine;
    QQmlContext *context = engine.rootContext();
    context->setContextProperty(QStringLiteral("webProfile"), &profile);
    context->setContextProperty(QStringLiteral("host"), &host);
    context->setContextProperty(QStringLiteral("exports"), &exports);
    context->setContextProperty(QStringLiteral("hostScript"), bocal::hostScript());
    context->setContextProperty(QStringLiteral("startPage"), bocal::startPage());
    context->setContextProperty(QStringLiteral("pageScale"), known && unit > 0 ? qBound(0.5, unit / 8.0, 5.0) : 1.0);
    engine.load(QUrl(QStringLiteral("qrc:/Main.qml")));
    if (engine.rootObjects().isEmpty()) return 1;
    return QGuiApplication::exec();
}

#include "main.moc"
