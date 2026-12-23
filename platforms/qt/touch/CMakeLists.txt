# Ubuntu Touch. Clickable (clickable.yaml) runs this inside its 24.04 image and
# packs the install folder as a click. Included from ../CMakeLists.txt.
find_package(Qt5 5.15 REQUIRED COMPONENTS WebEngine WebEngineCore WebChannel DBus Quick Qml)

add_executable(bocal main.cpp qml.qrc ../core/shell.cpp ../core/shell.h ../core/host.qrc)
target_link_libraries(bocal PRIVATE Qt5::WebEngine Qt5::WebEngineCore Qt5::WebChannel Qt5::DBus Qt5::Quick Qt5::Qml)
target_compile_definitions(bocal PRIVATE BOCAL_VERSION="${BOCAL_PACKAGE_VERSION}" BOCAL_CLICK_ID="${BOCAL_CLICK_ID}")

# Clickable passes these from the framework named in clickable.yaml.
set(CLICK_ARCH "arm64" CACHE STRING "")
set(CLICK_FRAMEWORK "ubuntu-touch-24.04-1.x" CACHE STRING "")
set(CLICK_POLICY_VERSION "2404.1" CACHE STRING "")
configure_file(manifest.json.in manifest.json @ONLY)
configure_file(bocal.apparmor.in bocal.apparmor @ONLY)

install(TARGETS bocal RUNTIME DESTINATION .)
install(DIRECTORY "${BOCAL_WEB}/" DESTINATION web)
install(FILES ${CMAKE_CURRENT_BINARY_DIR}/manifest.json ${CMAKE_CURRENT_BINARY_DIR}/bocal.apparmor bocal.desktop DESTINATION .)
install(FILES ../desktop/icons/512.png DESTINATION . RENAME bocal.png)
install(FILES ../../../LICENSE ../../../web-source/THIRD_PARTY_NOTICES.md DESTINATION .)
