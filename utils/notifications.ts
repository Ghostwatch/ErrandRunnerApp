import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { ref, push } from 'firebase/database';
import { database } from '../firebaseConfig';

// Configure notification handler
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export const registerForPushNotificationsAsync = async () => {
  let token;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      alert('Failed to get push token for push notification!');
      return;
    }

    // Get the push token
    token = (await Notifications.getExpoPushTokenAsync()).data;
    console.log('Push token:', token);
  } else {
    alert('Must use physical device for Push Notifications');
  }

  return token;
};

export const sendPushNotification = async (
  pushToken: string,
  title: string,
  body: string,
  data?: any
) => {
  const message = {
    to: pushToken,
    sound: 'default',
    title,
    body,
    data,
  };

  await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
  });
};

export const savePushTokenToDatabase = async (userId: string, pushToken: string) => {
  try {
    await push(ref(database, `userTokens/${userId}`), {
      token: pushToken,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error saving push token:', error);
  }
};

export const sendNotificationToUser = async (
  userId: string,
  title: string,
  message: string,
  data?: any
) => {
  // Save to Firebase Realtime Database (works when app is open)
  await push(ref(database, 'notifications'), {
    title,
    message,
    type: data?.type || 'info',
    userId,
    data,
    timestamp: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    read: false,
  });

  // For push notifications when app is closed, you would need to:
  // 1. Fetch user's push tokens from database
  // 2. Send push notification using sendPushNotification
  // Note: This requires a development build, not Expo Go
};

export const setupNotificationListeners = () => {
  // Listen for notifications received while app is in foreground
  const subscription = Notifications.addNotificationReceivedListener(notification => {
    console.log('Notification received:', notification);
  });

  // Listen for user tapping on notification
  const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
    console.log('Notification tapped:', response);
  });

  return () => {
    subscription.remove();
    responseSubscription.remove();
  };
};
