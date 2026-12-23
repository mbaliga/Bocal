// Bocal for Linux desktops: one window around the bundled web app.
#include "../core/shell.h"

#include <QApplication>
#include <QCloseEvent>
#include <QColor>
#include <QDesktopServices>
#include <QDir>
#include <QFile>
#include <QFileDialog>
#include <QFileInfo>
#include <QIcon>
#include <QLocalServer>
#include <QLocalSocket>
#include <QMessageBox>
#include <QPushButton>
#include <QSaveFile>
#include <QSettings>
#include <QShortcut>
#include <QStandardPaths>
#include <QTimer>
#include <QWebChannel>
#include <QWebEnginePage>
#include <QWebEngineProfile>
#include <QWebEngineScript>
#include <QWebEngineScriptCollection>
#include <QWebEngineSettings>
#include <QWebEngineView>
#include <functional>
#include <unistd.h>

namespace {

const QColor kDark(0x06, 0x06, 0x07), kLight(0xF7, 0xF5, 0xEE); // as BocalHost.kt

class Page : public QWebEnginePage {
public:
    using QWebEnginePage::QWebEnginePage;

protected:
    bool acceptNavigationRequest(const QUrl &url, NavigationType, bool) override { return bocal::isOwnPage(url); }
    bool javaScriptConfirm(const QUrl &, const QString &message) override
    {
        return QMessageBox::question(QWebEngineView::forPage(this), QStringLiteral("Bocal"), message,
                                     QMessageBox::Ok | QMessageBox::Cancel, QMessageBox::Cancel) == QMessageBox::Ok;
    }
};

class Window : public QWebEngineView {
public:
    explicit Window(const QString &files)
    {
        setWindowTitle(QStringLiteral("Bocal"));
        setContextMenuPolicy(Qt::NoContextMenu);
        setMinimumSize(360, 560);
        resize(1240, 820);
        restoreGeometry(m_settings.value(QStringLiteral("window")).toByteArray());

        // A named profile keeps the practice history and takes between runs.
        auto *profile = new QWebEngineProfile(QStringLiteral("bocal"), this);
        // From Qt 6.8 the engine remembers a "Not now" for good; ask again next time instead.
        QFile::remove(profile->persistentStoragePath() + QStringLiteral("/permissions.json"));
        profile->setHttpCacheType(QWebEngineProfile::MemoryHttpCache);
        profile->setSpellCheckEnabled(false);
        profile->setUrlRequestInterceptor(new bocal::NoNetwork(profile));
        profile->installUrlSchemeHandler(bocal::kScheme, new bocal::BundledFiles(files, profile));

        QWebEngineScript script;
        script.setName(QStringLiteral("bocal-host"));
        script.setInjectionPoint(QWebEngineScript::DocumentCreation);
        script.setWorldId(QWebEngineScript::MainWorld);
        script.setSourceCode(bocal::hostScript());
        profile->scripts()->insert(script);

        auto *page = new Page(profile, this);
        page->setBackgroundColor(m_settings.value(QStringLiteral("light")).toBool() ? kLight : kDark);
        page->settings()->setAttribute(QWebEngineSettings::PlaybackRequiresUserGesture, false);
        page->settings()->setAttribute(QWebEngineSettings::ErrorPageEnabled, false);
        page->settings()->setAttribute(QWebEngineSettings::PluginsEnabled, false);
        auto *channel = new QWebChannel(page);
        channel->registerObject(QStringLiteral("bocal"), &m_host);
        page->setWebChannel(channel);
        setPage(page);

        connect(page, &QWebEnginePage::featurePermissionRequested, this, &Window::askForMicrophone);
        connect(page, &QWebEnginePage::renderProcessTerminated, this, [this](QWebEnginePage::RenderProcessTerminationStatus status, int) {
            m_host.releaseScreen();
            if (status != QWebEnginePage::NormalTerminationStatus) QTimer::singleShot(500, this, [this] { load(bocal::startPage()); });
        });
        connect(&m_host, &bocal::Host::themeChanged, this, [this](bool light) {
            this->page()->setBackgroundColor(light ? kLight : kDark);
            m_settings.setValue(QStringLiteral("light"), light);
        });
        connect(&m_host, &bocal::Host::openRequested, this, [this](const QUrl &url) {
            if (!QDesktopServices::openUrl(url)) tell(QStringLiteral("No browser could open this link."), url.toDisplayString());
        });
        // Queued: the page's call returns before the dialog goes up.
        connect(&m_host, &bocal::Host::saveRequested, this, &Window::save, Qt::QueuedConnection);

        connect(new QShortcut(QKeySequence::Quit, this), &QShortcut::activated, this, &QWidget::close);
        load(bocal::startPage());
    }
    ~Window() override { delete page(); } // before its profile

protected:
    void closeEvent(QCloseEvent *event) override
    {
        m_settings.setValue(QStringLiteral("window"), saveGeometry());
        QWebEngineView::closeEvent(event);
    }

private:
    void askForMicrophone(const QUrl &origin, QWebEnginePage::Feature feature)
    {
        const auto answer = [this, origin, feature](bool allow) {
            page()->setFeaturePermission(origin, feature, allow ? QWebEnginePage::PermissionGrantedByUser : QWebEnginePage::PermissionDeniedByUser);
        };
        if (feature != QWebEnginePage::MediaAudioCapture || !bocal::isOwnPage(origin)) return answer(false);
        if (m_settings.value(QStringLiteral("microphone")).toBool()) return answer(true);

        // Linux has no system question for this, so Bocal asks once, at the
        // first tap on a button that listens.
        auto *box = new QMessageBox(QMessageBox::Question, QStringLiteral("Bocal"), QStringLiteral("Let Bocal use the microphone?"), QMessageBox::NoButton, this);
        box->setAttribute(Qt::WA_DeleteOnClose);
        box->setInformativeText(QStringLiteral("It listens only while the tuner or a recording is on. Nothing you play leaves this computer."));
        QPushButton *allow = box->addButton(QStringLiteral("Allow"), QMessageBox::AcceptRole);
        box->addButton(QStringLiteral("Not now"), QMessageBox::RejectRole);
        box->setDefaultButton(allow);
        connect(box, &QDialog::finished, this, [this, box, allow, answer] {
            const bool yes = box->clickedButton() == allow;
            if (yes) m_settings.setValue(QStringLiteral("microphone"), true);
            answer(yes);
        });
        box->open();
    }

    void save(const QString &file, const QString &, const QByteArray &bytes)
    {
        QString folder = m_settings.value(QStringLiteral("saveFolder")).toString();
        if (folder.isEmpty() || !QDir(folder).exists()) folder = QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation);
        if (!QDir(folder).exists()) folder = QDir::homePath();
        const QString path = QFileDialog::getSaveFileName(this, QStringLiteral("Save"), QDir(folder).filePath(file));
        if (!path.isEmpty()) {
            m_settings.setValue(QStringLiteral("saveFolder"), QFileInfo(path).absolutePath());
            // Written beside the target and moved into place, so a failed save never harms an older file.
            QSaveFile out(path);
            if (!out.open(QIODevice::WriteOnly) || out.write(bytes) != bytes.size() || !out.commit())
                tell(QStringLiteral("The file could not be saved."), out.errorString() + QStringLiteral("\nIt is still in Bocal."));
        }
        page()->runJavaScript(QStringLiteral("window.__bocalShell.saveDone()"));
    }

    void tell(const QString &text, const QString &detail)
    {
        QMessageBox box(QMessageBox::Warning, QStringLiteral("Bocal"), text, QMessageBox::Ok, this);
        box.setInformativeText(detail);
        box.exec();
    }

    QSettings m_settings{QStandardPaths::writableLocation(QStandardPaths::GenericConfigLocation) + QStringLiteral("/bocal.conf"), QSettings::IniFormat};
    bocal::Host m_host{bocal::KeepAwake::Service::Desktop};
};

} // namespace

int main(int argc, char *argv[])
{
    bocal::registerScheme();
    bocal::applyEngineFlags();
    QApplication app(argc, argv);
    QApplication::setApplicationName(QStringLiteral("bocal"));
    QApplication::setApplicationDisplayName(QStringLiteral("Bocal"));
    QApplication::setApplicationVersion(QStringLiteral(BOCAL_VERSION));
    QApplication::setDesktopFileName(QStringLiteral(BOCAL_APP_ID));
    QApplication::setWindowIcon(QIcon::fromTheme(QStringLiteral(BOCAL_APP_ID)));

    // One copy at a time: two would fight over the same practice history.
    const QString name = QStringLiteral("bocal-%1").arg(getuid());
    QLocalSocket other;
    other.connectToServer(name);
    if (other.waitForConnected(300)) return 0;
    QLocalServer::removeServer(name);
    QLocalServer server;
    server.setSocketOptions(QLocalServer::UserAccessOption);
    server.listen(name);

    Window window(QCoreApplication::applicationDirPath() + QStringLiteral("/" BOCAL_WEB_FROM_BIN));
    QObject::connect(&server, &QLocalServer::newConnection, &window, [&] {
        while (QLocalSocket *socket = server.nextPendingConnection()) socket->deleteLater();
        window.setWindowState((window.windowState() & ~Qt::WindowMinimized) | Qt::WindowActive);
        window.raise();
        window.activateWindow();
    });
    window.show();
    return QApplication::exec();
}
