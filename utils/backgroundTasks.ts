import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { ref, get, query, orderByChild, equalTo, limitToLast } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKGROUND_NOTIFICATION_TASK = 'BACKGROUND_NOTIFICATION_CHECK';
const LAST_CHECK_TIMESTAMP_KEY = 'last_notification_check_timestamp';

// Define the background task
TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async () => {
  try {
    const user = auth.currentUser;
    if (!user) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const lastCheckStr = await AsyncStorage.getItem(LAST_CHECK_TIMESTAMP_KEY);
    const lastCheck = lastCheckStr ? parseInt(lastCheckStr, 10) : Date.now() - 15 * 60 * 1000; // Default to 15 mins ago

    // Check for new notifications
    const notificationsRef = ref(database, `notifications/${user.uid}`);
    const notificationsQuery = query(
      notificationsRef,
      orderByChild('timestamp'),
      limitToLast(10)
    );

    const snapshot = await get(notificationsQuery);
    const now = Date.now();
    await AsyncStorage.setItem(LAST_CHECK_TIMESTAMP_KEY, now.toString());

    if (snapshot.exists()) {
      const data = snapshot.val();
      const newNotifications = Object.values(data).filter((n: any) => {
        const timestamp = new Date(n.timestamp || n.createdAt).getTime();
        return timestamp > lastCheck && !n.read;
      });

      if (newNotifications.length > 0) {
        // Show local notifications for new items
        for (const notification of newNotifications as any[]) {
          // Check if it's a ring notification
          const isRing = notification.type === 'chat_ring';
          
          await Notifications.scheduleNotificationAsync({
            content: {
              title: notification.title || 'New Notification',
              body: notification.message || 'You have a new update',
              data: notification.data || {},
              sound: isRing ? 'default' : undefined,
              vibrate: isRing ? [0, 500, 200, 500, 200, 500] : undefined,
            },
            trigger: null, // show immediately
          });

          if (isRing) {
            // Ringing only for 3 seconds - handled by OS notification but we can track
          }
        }
        return BackgroundFetch.BackgroundFetchResult.NewData;
      }
    }

    // Also check for unread chats
    const chatsRef = ref(database, 'chats');
    const chatsSnapshot = await get(chatsRef);
    if (chatsSnapshot.exists()) {
      const chatsData = chatsSnapshot.val();
      const unreadChats = Object.values(chatsData).filter((chat: any) => 
        chat.participants.includes(user.uid) && 
        chat.lastMessageSenderId !== user.uid && 
        chat.lastMessageRead === false &&
        new Date(chat.lastMessageAt).getTime() > lastCheck
      );

      if (unreadChats.length > 0) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'New Message',
            body: `You have ${unreadChats.length} new message${unreadChats.length > 1 ? 's' : ''}`,
          },
          trigger: null,
        });
        return BackgroundFetch.BackgroundFetchResult.NewData;
      }
    }

    return BackgroundFetch.BackgroundFetchResult.NoData;
  } catch (error) {
    console.error('Background fetch failed:', error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export const registerBackgroundNotificationTask = async () => {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK, {
        minimumInterval: 15 * 60, // 15 minutes
        stopOnTerminate: false, // android only
        startOnBoot: true, // android only
      });
      console.log('Background notification task registered');
    }
  } catch (err) {
    console.error('Task registration failed:', err);
  }
};

export const unregisterBackgroundNotificationTask = async () => {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_NOTIFICATION_TASK);
      console.log('Background notification task unregistered');
    }
  } catch (err) {
    console.error('Task unregistration failed:', err);
  }
};
