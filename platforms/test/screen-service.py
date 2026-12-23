#!/usr/bin/env python3
"""Stands in for the desktop's (session bus) or Ubuntu Touch's (system bus)
"keep the screen on" service, and writes down each call. CI has neither.
   screen-service.py desktop|touch <log file>"""
import sys

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

kind, log = sys.argv[1:]
NAME = "org.freedesktop.ScreenSaver" if kind == "desktop" else "com.canonical.Unity.Screen"
PATH = "/org/freedesktop/ScreenSaver" if kind == "desktop" else "/com/canonical/Unity/Screen"


def note(line):
    with open(log, "a", encoding="utf-8") as out:
        out.write(line + "\n")


class Screen(dbus.service.Object):
    if kind == "desktop":
        @dbus.service.method(NAME, in_signature="ss", out_signature="u")
        def Inhibit(self, app, reason):
            note(f"hold {app}: {reason}")
            return dbus.UInt32(7)

        @dbus.service.method(NAME, in_signature="u")
        def UnInhibit(self, cookie):
            assert cookie == 7
            note("release")
    else:
        @dbus.service.method(NAME, out_signature="i")
        def keepDisplayOn(self):
            note("hold")
            return dbus.Int32(7)

        @dbus.service.method(NAME, in_signature="i")
        def removeDisplayOnRequest(self, cookie):
            assert cookie == 7
            note("release")


dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
bus = dbus.SessionBus() if kind == "desktop" else dbus.SystemBus()
name = dbus.service.BusName(NAME, bus)
Screen(bus, PATH)
open(log, "w", encoding="utf-8").close()
GLib.MainLoop().run()
