package com.hasoweh.tripplanner;

import android.content.Context;
import android.util.AtomicFile;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Small text files in the app's private storage. Writes are all-or-nothing, so a crash can't corrupt a trip. */
final class Store {
    static final String TRIPS = "trips.json";
    static final String REMINDERS = "reminders.json";

    private Store() {}

    static synchronized String read(Context c, String name) {
        try {
            return new String(file(c, name).readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    static synchronized boolean write(Context c, String name, String text) {
        AtomicFile f = file(c, name);
        FileOutputStream out = null;
        try {
            out = f.startWrite();
            out.write(text.getBytes(StandardCharsets.UTF_8));
            f.finishWrite(out);
            return true;
        } catch (IOException e) {
            if (out != null) f.failWrite(out);
            return false;
        }
    }

    private static AtomicFile file(Context c, String name) {
        return new AtomicFile(new File(c.getFilesDir(), name));
    }
}
