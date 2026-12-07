import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sigma.tasks',
  appName: 'SIGMA',
  webDir: 'mobile-www',
  server: {
    url: 'https://sigmaaa-omega.vercel.app',
    cleartext: false,
    androidScheme: 'https',
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_sigma',
      iconColor: '#111110',
      sound: 'sigma_alarm.wav',
      presentationOptions: ['badge', 'sound', 'banner', 'list'],
    },
  },
};

export default config;
