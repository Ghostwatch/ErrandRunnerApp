import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, update, remove } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Button from '../components/Button';

interface NotificationDetailsScreenProps {
  route: {
    params: {
      notification: any;
    };
  };
  navigation: any;
}

const NotificationDetailsScreen: React.FC<NotificationDetailsScreenProps> = ({ route, navigation }) => {
  const { notification } = route.params;

  const handleMarkAsRead = async () => {
    if (!notification.id) return;

    try {
      await update(ref(database, `notifications/${notification.id}`), {
        read: true,
      });
      Alert.alert('Success', 'Notification marked as read');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to mark notification as read');
    }
  };

  const handleDeleteNotification = async () => {
    if (!notification.id) return;

    Alert.alert(
      'Delete Notification',
      'Are you sure you want to delete this notification?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await remove(ref(database, `notifications/${notification.id}`));
              Alert.alert('Success', 'Notification deleted');
              navigation.goBack();
            } catch (error) {
              Alert.alert('Error', 'Failed to delete notification');
            }
          },
        },
      ]
    );
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'errand_offer':
        return 'assignment';
      case 'success':
        return 'check-circle';
      case 'warning':
        return 'warning';
      case 'error':
        return 'error';
      case 'info':
      default:
        return 'info';
    }
  };

  const getNotificationColor = (type: string) => {
    switch (type) {
      case 'errand_offer':
        return colors.primary;
      case 'success':
        return colors.success;
      case 'warning':
        return colors.warning;
      case 'error':
        return colors.danger;
      case 'info':
      default:
        return colors.info;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.iconContainer, { backgroundColor: getNotificationColor(notification.type) + '20' }]}>
            <MaterialIcons
              name={getNotificationIcon(notification.type) as any}
              size={48}
              color={getNotificationColor(notification.type)}
            />
          </View>
          <Text style={styles.title}>{notification.title}</Text>
          <Text style={styles.timestamp}>
            {new Date(notification.timestamp || notification.createdAt).toLocaleString()}
          </Text>
          {!notification.read && (
            <View style={styles.unreadBadge}>
              <MaterialIcons name="notifications" size={16} color={colors.white} />
              <Text style={styles.unreadText}>Unread</Text>
            </View>
          )}
        </View>

        {/* Message */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Message</Text>
          <Text style={styles.message}>{notification.message}</Text>
        </View>

        {/* Errand Offer Details */}
        {notification.type === 'errand_offer' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Errand Details</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Errand Title:</Text>
              <Text style={styles.detailValue}>{notification.errandTitle}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Runner Name:</Text>
              <Text style={styles.detailValue}>{notification.runnerName}</Text>
            </View>
            {notification.runnerPhone && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Runner Phone:</Text>
                <Text style={styles.detailValue}>{notification.runnerPhone}</Text>
              </View>
            )}
            {notification.paymentMethod && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Payment Method:</Text>
                <Text style={styles.detailValue}>
                  {notification.paymentMethod.toUpperCase()}
                </Text>
              </View>
            )}
            {notification.totalCost && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Total Cost:</Text>
                <Text style={[styles.detailValue, { color: colors.success, fontWeight: '700' }]}>
                  {notification.totalCost}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* System Notification Details */}
        {notification.type === 'info' && notification.audience && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Notification Details</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Audience:</Text>
              <Text style={styles.detailValue}>
                {notification.audience === 'all' ? 'All Users' : notification.audience}
              </Text>
            </View>
            {notification.createdBy && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Sent By:</Text>
                <Text style={styles.detailValue}>Admin</Text>
              </View>
            )}
          </View>
        )}

        {/* Actions */}
        <View style={styles.actions}>
          {!notification.read && (
            <Button
              title="Mark as Read"
              onPress={handleMarkAsRead}
              style={styles.actionButton}
            />
          )}
          <Button
            title="Delete Notification"
            onPress={handleDeleteNotification}
            variant="outline"
            style={styles.actionButton}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
    textAlign: 'center',
    marginBottom: 8,
  },
  timestamp: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 12,
  },
  unreadBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  unreadText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.white,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  message: {
    fontSize: 16,
    color: colors.dark,
    lineHeight: 24,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  detailLabel: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  actions: {
    marginTop: 8,
  },
  actionButton: {
    marginBottom: 12,
  },
});

export default NotificationDetailsScreen;
