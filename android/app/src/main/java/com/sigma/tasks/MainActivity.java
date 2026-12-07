package com.sigma.tasks;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    ensureNotificationChannels();
  }

  private void ensureNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager manager = getSystemService(NotificationManager.class);
    if (manager == null) return;

    Uri alarmSound = Uri.parse(
      ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/" + R.raw.sigma_alarm
    );
    AudioAttributes alarmAudio = new AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build();

    NotificationChannel alarms = new NotificationChannel(
      "sigma_alarms",
      "SIGMA Task Alarms",
      NotificationManager.IMPORTANCE_HIGH
    );
    alarms.setDescription("10-minute task alarms and anytime reminders");
    alarms.enableVibration(true);
    alarms.setVibrationPattern(new long[] { 0, 260, 140, 260, 140, 320 });
    alarms.setSound(alarmSound, alarmAudio);
    manager.createNotificationChannel(alarms);

    NotificationChannel updates = new NotificationChannel(
      "sigma_tasks",
      "SIGMA Task Alerts",
      NotificationManager.IMPORTANCE_HIGH
    );
    updates.setDescription("Task completions and team notifications");
    updates.enableVibration(true);
    manager.createNotificationChannel(updates);
  }
}
