import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { ref, onValue, off, update, get } from 'firebase/database';
import { AppState, AppStateStatus, Modal, View, Text, StyleSheet, Linking, TouchableOpacity } from 'react-native';
import { database } from '../firebaseConfig';
import { auth } from '../firebaseConfig';
import { useNetwork } from './NetworkContext';
import { registerBackgroundNotificationTask } from '../utils/backgroundTasks';
import Constants from 'expo-constants';
import { colors } from '../constants/colors';
import { MaterialIcons } from '@expo/vector-icons';

interface NotificationContextType {
  unreadCount: number;
  unreadChatCount: number;
  refreshCount: () => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType>({
  unreadCount: 0,
  unreadChatCount: 0,
  refreshCount: async () => {},
  markAsRead: async () => {},
});

export const useNotificationCount = () => useContext(NotificationContext);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const { isConnected, isInternetReachable } = useNetwork();
  const appState = useRef(AppState.currentState);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateInfo, setUpdateInfo] = useState({
    latestVersion: '',
    downloadUrl: '',
    message: '',
    isMandatory: false,
  });

  const currentVersion = Constants.expoConfig?.version || '1.0.0';

  const trackAppVersion = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      await update(ref(database, `users/${user.uid}`), {
        lastAppVersion: currentVersion,
        lastLogin: new Date().toISOString(),
        deviceInfo: {
          platform: Constants.platform,
          deviceName: Constants.deviceName,
        }
      });
    } catch (error) {
      console.error('Error tracking app version:', error);
    }
  }, [currentVersion]);

  const checkAppUpdate = useCallback(async () => {
    try {
      const configRef = ref(database, 'settings/appConfig');
      const snapshot = await get(configRef);
      if (snapshot.exists()) {
        const config = snapshot.val();
        const { latestVersion, downloadUrl, message, minRequiredVersion } = config;

        // Simple version comparison (e.g., "1.0.0" < "1.0.1")
        const compareVersions = (v1: string, v2: string) => {
          const parts1 = v1.split('.').map(Number);
          const parts2 = v2.split('.').map(Number);
          for (let i = 0; i < 3; i++) {
            if (parts1[i] < parts2[i]) return -1;
            if (parts1[i] > parts2[i]) return 1;
          }
          return 0;
        };

        if (compareVersions(currentVersion, minRequiredVersion) < 0) {
          setUpdateInfo({
            latestVersion,
            downloadUrl,
            message: message || `A critical update (v${latestVersion}) is required to continue using the app.`,
            isMandatory: true,
          });
          setShowUpdateModal(true);
        } else if (compareVersions(currentVersion, latestVersion) < 0) {
          setUpdateInfo({
            latestVersion,
            downloadUrl,
            message: message || `A new version (v${latestVersion}) is available. Update now for the best experience!`,
            isMandatory: false,
          });
          setShowUpdateModal(true);
        }
      }
    } catch (error) {
      console.error('Error checking app update:', error);
    }
  }, [currentVersion]);

  const loadUnreadCount = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      // Manual fetch for immediate update
      const privateNotificationsRef = ref(database, `notifications/${user.uid}`);
      const snapshot = await get(privateNotificationsRef);
      if (snapshot.exists()) {
        const data = snapshot.val();
        const notifications = Object.values(data) as any[];
        const unread = notifications.filter(n => !n.read).length;
        setUnreadCount(unread);
      }

      const chatsRef = ref(database, 'chats');
      const chatsSnapshot = await get(chatsRef);
      if (chatsSnapshot.exists()) {
        const data = chatsSnapshot.val();
        const chats = Object.values(data) as any[];
        const unreadChats = chats.filter(chat => 
          chat.participants.includes(user.uid) && 
          chat.lastMessageSenderId !== user.uid && 
          chat.lastMessageRead === false
        ).length;
        setUnreadChatCount(unreadChats);
      }
    } catch (error) {
      console.error('Error loading unread counts:', error);
    }
  }, []);

  const setupListeners = useCallback(() => {
    const user = auth.currentUser;
    if (!user) return () => {};

    // Listen to private notifications
    const privateNotificationsRef = ref(database, `notifications/${user.uid}`);
    onValue(privateNotificationsRef, (snapshot) => {
      const data = snapshot.val() || {};
      const notifications = Object.values(data) as any[];
      const unread = notifications.filter(n => !n.read).length;
      setUnreadCount(unread);
    });

    // Listen to unread chats
    const chatsRef = ref(database, 'chats');
    onValue(chatsRef, (snapshot) => {
      const data = snapshot.val() || {};
      const chats = Object.values(data) as any[];
      const unreadChats = chats.filter(chat => 
        chat.participants.includes(user.uid) && 
        chat.lastMessageSenderId !== user.uid && 
        chat.lastMessageRead === false
      ).length;
      setUnreadChatCount(unreadChats);
    });

    return () => {
      off(privateNotificationsRef);
      off(chatsRef);
    };
  }, []);

  const markAsRead = async (notificationId: string) => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      await update(ref(database, `notifications/${user.uid}/${notificationId}`), {
        read: true,
      });
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  // Handle App State changes (Background -> Foreground)
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (
        appState.current.match(/inactive|background/) &&
        nextAppState === 'active'
      ) {
        console.log('App has come to the foreground!');
        if (isConnected && isInternetReachable !== false) {
          loadUnreadCount();
        }
      }
      appState.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, [isConnected, isInternetReachable, loadUnreadCount]);

  // Handle Network changes
  useEffect(() => {
    if (isConnected && isInternetReachable !== false) {
      console.log('Internet connection detected, refreshing notifications');
      loadUnreadCount();
    }
  }, [isConnected, isInternetReachable, loadUnreadCount]);

  // Register background task and setup listeners
  useEffect(() => {
    let unsubscribe = () => {};
    
    const init = async () => {
      const user = auth.currentUser;
      if (user) {
        unsubscribe = setupListeners();
        await registerBackgroundNotificationTask();
        await trackAppVersion();
        await checkAppUpdate();
      }
    };

    init();

    return () => {
      unsubscribe();
    };
  }, [setupListeners, trackAppVersion, checkAppUpdate]);

  return (
    <NotificationContext.Provider value={{ unreadCount, unreadChatCount, refreshCount: loadUnreadCount, markAsRead }}>
      {children}
      
      <Modal
        visible={showUpdateModal}
        transparent
        animationType="fade"
        onRequestClose={() => !updateInfo.isMandatory && setShowUpdateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.updateCard}>
            <View style={[styles.iconContainer, { backgroundColor: updateInfo.isMandatory ? colors.danger + '10' : colors.primary + '10' }]}>
              <MaterialIcons 
                name={updateInfo.isMandatory ? "system-update" : "new-releases"} 
                size={40} 
                color={updateInfo.isMandatory ? colors.danger : colors.primary} 
              />
            </View>
            
            <Text style={styles.updateTitle}>
              {updateInfo.isMandatory ? 'Mandatory Update' : 'New Update Available'}
            </Text>
            
            <Text style={styles.updateMessage}>{updateInfo.message}</Text>
            
            <TouchableOpacity 
              style={[styles.updateButton, { backgroundColor: updateInfo.isMandatory ? colors.danger : colors.primary }]}
              onPress={() => Linking.openURL(updateInfo.downloadUrl)}
            >
              <Text style={styles.updateButtonText}>Update Now (v{updateInfo.latestVersion})</Text>
            </TouchableOpacity>

            {!updateInfo.isMandatory && (
              <TouchableOpacity 
                style={styles.skipButton}
                onPress={() => setShowUpdateModal(false)}
              >
                <Text style={styles.skipButtonText}>Later</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </NotificationContext.Provider>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  updateCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  updateTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.dark,
    marginBottom: 12,
    textAlign: 'center',
  },
  updateMessage: {
    fontSize: 16,
    color: colors.gray,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  updateButton: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  updateButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  skipButton: {
    paddingVertical: 8,
  },
  skipButtonText: {
    color: colors.gray,
    fontSize: 14,
    fontWeight: '500',
  },
});
