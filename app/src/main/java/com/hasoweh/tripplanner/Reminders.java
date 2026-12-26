package com.hasoweh.tripplanner;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * Shows the reminders that core.js worked out: a list of {date, title, text}, at most one per day, at 9:00.
 * One alarm is set at a time, for the next date on the list.
 */
public class Reminders extends BroadcastReceiver {
    private static final LocalTime AT = LocalTime.of(9, 0);
    private static final String CHANNEL = "reminders";
    private static final String LAST_SHOWN = "lastShown";

    @Override
    public void onReceive(Context c, Intent intent) {
        // Also runs after a restart, which catches a reminder that came due while the phone was off
        LocalDate today = LocalDate.now();
        SharedPreferences prefs = c.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
        if (!LocalTime.now().isBefore(AT) && !today.toString().equals(prefs.getString(LAST_SHOWN, ""))) {
            JSONArray all = all(c);
            for (int i = 0; i < all.length(); i++) {
                JSONObject r = all.optJSONObject(i);
                if (r != null && today.toString().equals(r.optString("date"))) {
                    show(c, r);
                    prefs.edit().putString(LAST_SHOWN, today.toString()).apply();
                }
            }
        }
        schedule(c);
    }

    static void schedule(Context c) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent fire = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminders.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(fire);

        LocalDate from = LocalTime.now().isBefore(AT) ? LocalDate.now() : LocalDate.now().plusDays(1);
        JSONArray all = all(c); // sorted by date
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            String date = r == null ? "" : r.optString("date");
            if (date.compareTo(from.toString()) < 0) continue;
            long at = LocalDate.parse(date).atTime(AT).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
            return;
        }
    }

    private static JSONArray all(Context c) {
        try {
            return new JSONArray(Store.read(c, Store.REMINDERS));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void show(Context c, JSONObject r) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Trip reminders", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 0,
                new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN), PendingIntent.FLAG_IMMUTABLE);
        String text = r.optString("text");
        nm.notify(1, new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setColor(c.getColor(R.color.sign))
                .setContentTitle(r.optString("title"))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}
