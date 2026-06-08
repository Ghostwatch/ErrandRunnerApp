import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, off, push, update, remove, get } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Notification } from '../types';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';

import * as Notifications from 'expo-notifications';
import { Platform, Linking } from 'react-native';

interface ErrandOfferNotification {
  id: string;
  type: 'errand_offer';
  errandId: string;
  errandTitle: string;
  runnerName: string;
  runnerId: string;
  runnerPhone?: string;
  paymentMethod?: 'cash' | 'mobile' | 'bank';
  totalCost?: string;
  timestamp: string;
  createdAt: string;
  read: boolean;
}

const NotificationsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [notifications, setNotifications] = useState<ErrandOfferNotification[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showSendForm, setShowSendForm] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userRole, setUserRole] = useState<'admin' | 'runner' | 'client' | null>(null);
  const [newNotification, setNewNotification] = useState({
    title: '',
    message: '',
    type: 'info' as Notification['type'],
    audience: 'all' as Notification['audience'],
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setCurrentUser(user);
        loadNotifications(user.uid);
        loadUserRole(user.uid);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    // Local notifications listener for in-app alerts
    const subscription = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received in-app:', notification);
    });

    return () => subscription.remove();
  }, []);

  const loadUserRole = (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setUserRole(snapshot.val().role);
      }
    });
  };

  const loadNotifications = (userId: string) => {
    // Load from private notifications path
    const privateNotificationsRef = ref(database, `notifications/${userId}`);
    onValue(privateNotificationsRef, async (snapshot) => {
      const data = snapshot.val() || {};
      const notificationsArray = Object.entries(data)
        .map(([id, notificationData]) => ({
          ...(notificationData as ErrandOfferNotification),
          id,
        }))
        .filter(n => n.type !== 'new_chat_message') // Filter out chat notifications from system list
        .sort((a, b) => new Date(b.timestamp || b.createdAt).getTime() - new Date(a.timestamp || a.createdAt).getTime());
      
      // Trigger local notification for the latest unread one if it's new
      const latestUnread = notificationsArray.find(n => !n.read);
      if (latestUnread && (!notifications.length || latestUnread.id !== notifications[0].id)) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: latestUnread.type.replace('_', ' ').toUpperCase(),
            body: latestUnread.errandTitle ? `Update for: ${latestUnread.errandTitle}` : 'You have a new update.',
            data: { id: latestUnread.id },
          },
          trigger: null, // send immediately
        });
      }

      setNotifications(notificationsArray);
    });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      if (currentUser) {
        loadNotifications(currentUser.uid);
      }
      setRefreshing(false);
    }, 1000);
  };

  const handleMarkAsRead = async (notificationId: string) => {
    try {
      await update(ref(database, `notifications/${currentUser?.uid}/${notificationId}`), {
        read: true,
      });
    } catch (error) {
      Alert.alert('Error', 'Failed to mark notification as read');
    }
  };

  const handleOpenNotification = (notification: ErrandOfferNotification) => {
    if (notification.errandId) {
      navigation.navigate('ErrandDetails', { errandId: notification.errandId });
    } else {
      navigation.navigate('NotificationDetails', { notification });
    }
    // Also mark as read when opened
    handleMarkAsRead(notification.id);
  };

  const handleAcceptErrandOffer = async (notification: ErrandOfferNotification) => {
    Alert.alert(
      'Accept Errand Offer',
      `${notification.runnerName} has offered to run "${notification.errandTitle}" for N${notification.totalCost}. Do you accept?`,
      [
        { text: 'Reject', style: 'destructive', onPress: () => handleRejectErrandOffer(notification) },
        { text: 'Accept', onPress: async () => {
          try {
            // Update errand status to awaiting_payment
            await update(ref(database, `errands/${notification.errandId}`), {
              status: 'awaiting_payment',
              acceptedAt: new Date().toISOString(),
            });

            // Mark notification as read
            await update(ref(database, `notifications/${currentUser?.uid}/${notification.id}`), {
              read: true,
            });

            // Send notification to runner
            await push(ref(database, `notifications/${notification.runnerId}`), {
              type: 'info',
              title: 'Offer Accepted - Awaiting Payment',
              message: `Your offer for "${notification.errandTitle}" was accepted! The client is now making the payment.`,
              timestamp: new Date().toISOString(),
              read: false,
            });

            Alert.alert('Success', 'Errand offer accepted. Please go to errand details to confirm payment.');
          } catch (error) {
            Alert.alert('Error', 'Failed to accept errand offer');
          }
        }},
      ]
    );
  };

  const handleRejectErrandOffer = async (notification: ErrandOfferNotification) => {
    try {
      // Update errand status back to pending
      await update(ref(database, `errands/${notification.errandId}`), {
        status: 'pending',
        runnerId: null,
        runnerName: null,
        runnerPhone: null,
        paymentMethod: null,
        costs: null,
        acceptedAt: null,
      });

      // Mark notification as read
      await update(ref(database, `notifications/${currentUser?.uid}/${notification.id}`), {
        read: true,
      });

      // Send notification to runner
      await push(ref(database, `notifications/${notification.runnerId}`), {
        type: 'warning',
        title: 'Errand Offer Rejected',
        message: `Your offer to run "${notification.errandTitle}" was rejected by the owner.`,
        timestamp: new Date().toISOString(),
        read: false,
      });

      Alert.alert('Success', 'Errand offer rejected');
    } catch (error) {
      Alert.alert('Error', 'Failed to reject errand offer');
    }
  };

  const handleMarkAllAsRead = async () => {
    Alert.alert(
      'Mark All as Read',
      'Are you sure you want to mark all notifications as read?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark All Read',
          onPress: async () => {
            try {
              const updates: Record<string, any> = {};
              notifications.forEach(notification => {
                if (!notification.read) {
                  updates[`notifications/${currentUser?.uid}/${notification.id}/read`] = true;
                }
              });
              await update(ref(database), updates);
              Alert.alert('Success', 'All notifications marked as read');
            } catch (error) {
              Alert.alert('Error', 'Failed to mark all notifications as read');
            }
          },
        },
      ]
    );
  };

  const handleClearAll = async () => {
    Alert.alert(
      'Clear All Notifications',
      'Are you sure you want to delete all notifications? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            try {
              await remove(ref(database, `notifications/${currentUser?.uid}`));
              Alert.alert('Success', 'All notifications cleared');
            } catch (error) {
              Alert.alert('Error', 'Failed to clear notifications');
            }
          },
        },
      ]
    );
  };

  const handleSendNotification = async () => {
    if (!newNotification.title.trim() || !newNotification.message.trim()) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    try {
      const notificationData = {
        title: newNotification.title,
        message: newNotification.message,
        type: newNotification.type,
        createdAt: new Date().toISOString(),
        read: false,
        createdBy: currentUser?.uid || 'admin',
      };

      const usersRef = ref(database, 'users');
      const snapshot = await get(usersRef);
      const users = snapshot.val() || {};

      const updates: Record<string, any> = {};
      Object.entries(users).forEach(([uid, userData]: [string, any]) => {
        if (
          newNotification.audience === 'all' ||
          (newNotification.audience === 'runners' && userData.role === 'runner') ||
          (newNotification.audience === 'clients' && userData.role === 'client') ||
          (newNotification.audience === 'admins' && userData.role === 'admin')
        ) {
          const newNotificationRef = push(ref(database, `notifications/${uid}`));
          updates[`notifications/${uid}/${newNotificationRef.key}`] = notificationData;
        }
      });

      await update(ref(database), updates);

      Alert.alert('Success', 'Notification sent successfully');
      setNewNotification({
        title: '',
        message: '',
        type: 'info',
        audience: 'all',
      });
      setShowSendForm(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to send notification');
    }
  };

  const renderNotificationCard = (notification: any) => {
    const isErrandOffer = notification.type === 'errand_offer';

    const handleLinkPress = (text: string) => {
      const urlRegex = /(https?:\/\/[^\s]+)/g;
      const urls = text.match(urlRegex);
      if (urls && urls.length > 0) {
        Linking.openURL(urls[0]);
      }
    };

    const typeColors = {
      info: colors.info,
      warning: colors.warning,
      error: colors.danger,
      success: colors.success,
      errand_offer: colors.primary,
    };

    const typeIcons: Record<string, keyof typeof MaterialIcons.glyphMap> = {
      info: 'info',
      warning: 'warning',
      error: 'error',
      success: 'check-circle',
      errand_offer: 'directions-run',
    };

    return (
      <TouchableOpacity
        key={notification.id}
        style={[
          styles.notificationCard,
          !notification.read && styles.unreadCard
        ]}
        onPress={() => handleOpenNotification(notification)}
        onLongPress={() => {
          Alert.alert('Delete Notification', 'Are you sure you want to delete this notification?', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                try {
                  await remove(ref(database, `notifications/${currentUser?.uid}/${notification.id}`));
                } catch (error) {
                  Alert.alert('Error', 'Failed to delete notification');
                }
              },
            },
          ]);
        }}
        activeOpacity={0.7}
      >
        <View style={styles.notificationHeader}>
          <View style={styles.notificationLeft}>
            <View style={[styles.notificationIconContainer, { backgroundColor: typeColors[notification.type] + '20' }]}>
              <MaterialIcons
                name={typeIcons[notification.type] || 'info'}
                size={20}
                color={typeColors[notification.type]}
              />
            </View>
            <View style={styles.notificationInfo}>
              <Text style={styles.notificationTitle}>
                {isErrandOffer ? `Errand Offer: ${notification.errandTitle}` : (notification.title || 'Notification')}
              </Text>
              {notification.message && (
                <TouchableOpacity onPress={() => handleLinkPress(notification.message)}>
                  <Text style={styles.notificationMessage}>{notification.message}</Text>
                </TouchableOpacity>
              )}
              <Text style={styles.notificationTime}>
                {new Date(notification.timestamp || notification.createdAt).toLocaleString()}
              </Text>
            </View>
          </View>
          <View style={[styles.typeIndicator, { backgroundColor: typeColors[notification.type] }]} />
        </View>

        {isErrandOffer && (
          <View style={styles.errandOfferDetails}>
            <Text style={styles.offerDetail}>
              <Text style={styles.offerLabel}>Runner: </Text>
              {notification.runnerName}
            </Text>
            <Text style={styles.offerDetail}>
              <Text style={styles.offerLabel}>Payment: </Text>
              {notification.paymentMethod?.toUpperCase()}
            </Text>
            <Text style={styles.offerDetail}>
              <Text style={styles.offerLabel}>Total Cost: </Text>
              N${notification.totalCost}
            </Text>
          </View>
        )}

        <View style={styles.notificationActions}>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.primary + '20' }]}
            onPress={() => handleOpenNotification(notification)}
          >
            <Text style={[styles.actionButtonText, { color: colors.primary }]}>
              Open
            </Text>
          </TouchableOpacity>

          {!notification.read && !isErrandOffer && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.info + '20' }]}
              onPress={() => handleMarkAsRead(notification.id)}
            >
              <Text style={[styles.actionButtonText, { color: colors.info }]}>
                Mark as Read
              </Text>
            </TouchableOpacity>
          )}

          {isErrandOffer && !notification.read && (
            <View style={styles.offerActions}>
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: colors.success + '20' }]}
                onPress={() => handleAcceptErrandOffer(notification)}
              >
                <Text style={[styles.actionButtonText, { color: colors.success }]}>
                  Accept
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: colors.danger + '20' }]}
                onPress={() => handleRejectErrandOffer(notification)}
              >
                <Text style={[styles.actionButtonText, { color: colors.danger }]}>
                  Reject
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>System Notifications</Text>
        <Text style={styles.subtitle}>
          {unreadCount > 0 ? `${unreadCount} unread notifications` : 'All notifications read'}
        </Text>
      </View>

      {/* Action Buttons */}
      <View style={styles.actionBar}>
        <TouchableOpacity
          style={[styles.actionBarButton, { backgroundColor: colors.info + '20' }]}
          onPress={handleMarkAllAsRead}
        >
          <Text style={[styles.actionBarText, { color: colors.info }]}>
            Mark All Read
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionBarButton, { backgroundColor: colors.danger + '20' }]}
          onPress={handleClearAll}
        >
          <Text style={[styles.actionBarText, { color: colors.danger }]}>
            Clear All
          </Text>
        </TouchableOpacity>
        {userRole === 'admin' && (
          <TouchableOpacity
            style={[styles.actionBarButton, { backgroundColor: colors.primary + '20' }]}
            onPress={() => setShowSendForm(!showSendForm)}
          >
            <Text style={[styles.actionBarText, { color: colors.primary }]}>
              {showSendForm ? 'Cancel' : 'Send Notification'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Send Notification Form */}
      {showSendForm && (
        <View style={styles.sendForm}>
          <Text style={styles.formTitle}>Send New Notification</Text>
          
          <Input
            label="Recipient Type"
            value={newNotification.audience}
            onChangeText={(value) => setNewNotification(prev => ({ ...prev, audience: value as Notification['audience'] }))}
            placeholder="Select audience"
          />

          <Input
            label="Notification Type"
            value={newNotification.type}
            onChangeText={(value) => setNewNotification(prev => ({ ...prev, type: value as Notification['type'] }))}
            placeholder="Select type"
          />

          <Input
            label="Title"
            value={newNotification.title}
            onChangeText={(value) => setNewNotification(prev => ({ ...prev, title: value }))}
            placeholder="Enter notification title"
          />

          <Input
            label="Message"
            value={newNotification.message}
            onChangeText={(value) => setNewNotification(prev => ({ ...prev, message: value }))}
            placeholder="Enter notification message"
            multiline
            numberOfLines={3}
          />

          <Button
            title="Send Notification"
            onPress={handleSendNotification}
            style={styles.sendButton}
          />
        </View>
      )}

      {/* Notifications List */}
      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {notifications.length > 0 ? (
          notifications.map(renderNotificationCard)
        ) : (
          <View style={styles.emptyState}>
            <MaterialIcons name="notifications-none" size={60} color={colors.gray} />
            <Text style={styles.emptyStateTitle}>No notifications</Text>
            <Text style={styles.emptyStateText}>
              No system notifications have been sent yet
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
  },
  subtitle: {
    fontSize: 14,
    color: colors.gray,
    marginTop: 4,
  },
  actionBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 8,
  },
  actionBarButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flex: 1,
    alignItems: 'center',
  },
  actionBarText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sendForm: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
  },
  sendButton: {
    marginTop: 8,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  notificationCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  unreadCard: {
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  notificationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  notificationLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  notificationIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  notificationInfo: {
    flex: 1,
  },
  notificationTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  notificationMessage: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 8,
    lineHeight: 20,
  },
  notificationMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  notificationAudience: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '500',
  },
  notificationTime: {
    fontSize: 12,
    color: colors.gray,
  },
  typeIndicator: {
    width: 4,
    height: 40,
    borderRadius: 2,
  },
  notificationActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flex: 1,
    alignItems: 'center',
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  errandOfferDetails: {
    backgroundColor: `${colors.primary}10`,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  offerDetail: {
    fontSize: 14,
    color: colors.dark,
    marginBottom: 4,
  },
  offerLabel: {
    fontWeight: '600',
    color: colors.gray,
  },
  offerActions: {
    flexDirection: 'row',
    gap: 8,
    flex: 1,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyStateIcon: {
    fontSize: 60,
    marginBottom: 16,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 8,
  },
  emptyStateText: {
    fontSize: 14,
    color: colors.gray,
    textAlign: 'center',
  },
});

export default NotificationsScreen;
