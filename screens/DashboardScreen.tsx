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
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ref, onValue, off, update } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { User, Errand, UserRole, Verification } from '../types';
import { colors, gradients } from '../constants/colors';
import Button from '../components/Button';
import { Switch } from 'react-native';
import { useNotificationCount } from '../contexts/NotificationContext';

interface DashboardStats {
  totalUsers: number;
  activeRunners: number;
  pendingErrands: number;
  totalRevenue: number;
}

const DashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const { unreadCount, unreadChatCount } = useNotificationCount();
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [stats, setStats] = useState<DashboardStats>({
    totalUsers: 0,
    activeRunners: 0,
    pendingErrands: 0,
    totalRevenue: 0,
  });
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      loadUserData(uid);
    }
    return () => {
      const usersRef = ref(database, `users/${auth.currentUser?.uid}`);
      off(usersRef);
      const verificationsRef = ref(database, 'verifications');
      off(verificationsRef);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadDashboardData();
      setIsOnline(currentUser.isOnline || false);
    }
  }, [currentUser]);

  const loadUserData = async (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setCurrentUser(snapshot.val());
      }
    });
  };

  const toggleOnlineStatus = async (value: boolean) => {
    if (!currentUser) return;
    
    setIsOnline(value);
    try {
      await update(ref(database, `users/${currentUser.uid}`), {
        isOnline: value,
      });
    } catch (error) {
      Alert.alert('Error', 'Failed to update online status');
      setIsOnline(!value);
    }
  };

  const loadDashboardData = () => {
    // Load users
    const usersRef = ref(database, 'users');
    onValue(usersRef, (snapshot) => {
      const users = snapshot.val() || {};
      const usersArray = Object.values(users) as User[];
      
      const totalUsers = usersArray.length;
      const activeRunners = usersArray.filter(u => u.role === 'runner' && u.status === 'verified').length;
      
      setStats(prev => ({
        ...prev,
        totalUsers,
        activeRunners,
      }));
    });

    // Load errands
    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      const errands = snapshot.val() || {};
      const errandsArray = Object.values(errands) as Errand[];
      
      const pendingErrands = errandsArray.filter(e => e.status === 'pending').length;
      const completedErrands = errandsArray.filter(e => e.status === 'completed');
      const totalRevenue = completedErrands.reduce((sum, e) => sum + (e.costs?.total || e.amount), 0);
      
      setStats(prev => ({
        ...prev,
        pendingErrands,
        totalRevenue,
      }));
    });

    // Load pending verifications
    const verificationsRef = ref(database, 'verifications');
    onValue(verificationsRef, (snapshot) => {
      const verifications = snapshot.val() || {};
      const pendingCount = Object.values(verifications).filter((v: any) => v.status === 'pending').length;
      setPendingVerifications(pendingCount);
    });

    // Load recent activity
    const activityRef = ref(database, 'activity');
    onValue(activityRef, (snapshot) => {
      const data = snapshot.val() || {};
      const activities = Object.values(data).map((a: any) => ({
        time: new Date(a.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        user: a.userName || 'System',
        action: a.type.replace(/_/g, ' ').toUpperCase(),
        details: a.details || '',
        status: a.type.includes('error') ? 'error' : a.type.includes('approved') ? 'success' : 'info',
        timestamp: a.timestamp
      }));
      setRecentActivity(activities.sort((a, b) => b.timestamp - a.timestamp).slice(0, 10));
    });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadDashboardData();
      setRefreshing(false);
    }, 1000);
  };

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut(auth);
            } catch (error) {
              Alert.alert('Error', 'Failed to logout');
            }
          },
        },
      ]
    );
  };

  const renderStatCard = (title: string, value: string | number, subtitle: string, variant: 'primary' | 'success' | 'warning' | 'danger' | 'info', iconName: keyof typeof MaterialIcons.glyphMap) => {
    const cardColors = {
      primary: colors.primary,
      success: colors.success,
      warning: colors.warning,
      danger: colors.danger,
      info: colors.info,
    };

    return (
      <View style={[styles.statCard, { borderTopColor: cardColors[variant] }]}>
        <View style={[styles.statIcon, { backgroundColor: cardColors[variant] }]}>
          <MaterialIcons name={iconName} size={28} color={colors.white} />
        </View>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{title}</Text>
        <Text style={styles.statSubtitle}>{subtitle}</Text>
      </View>
    );
  };

  const renderMenuItem = (title: string, iconName: keyof typeof MaterialIcons.glyphMap, onPress: () => void, badge?: number) => (
    <TouchableOpacity
      style={styles.menuItem}
      onPress={onPress}
    >
      <MaterialIcons name={iconName} size={24} color={colors.gray} style={styles.menuIcon} />
      <Text style={styles.menuText}>{title}</Text>
      {badge !== undefined && badge > 0 && (
        <View style={[styles.badge, { backgroundColor: colors.danger }]}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
    </TouchableOpacity>
  );

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Dashboard</Text>
          <Text style={styles.subtitle}>Welcome back, {currentUser.fullName}</Text>
        </View>
        <View style={styles.headerRight}>
          {currentUser.role === 'runner' && (
            <View style={styles.onlineStatus}>
              <Text style={[styles.onlineText, { color: isOnline ? colors.success : colors.gray }]}>
                {isOnline ? 'Online' : 'Offline'}
              </Text>
              <Switch
                value={isOnline}
                onValueChange={toggleOnlineStatus}
                trackColor={{ false: colors.gray + '40', true: colors.success + '40' }}
                thumbColor={isOnline ? colors.success : colors.white}
              />
            </View>
          )}
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Stats Cards */}
        <View style={styles.statsGrid}>
          {renderStatCard('Total Users', stats.totalUsers, '+12% this month', 'primary', 'people')}
          {renderStatCard('Active Runners', stats.activeRunners, '+8% this month', 'success', 'directions-run')}
          {renderStatCard('Pending Errands', stats.pendingErrands, 'Require attention', 'warning', 'pending-actions')}
          {renderStatCard('Total Revenue', `$${stats.totalRevenue}`, '+23% this month', 'danger', 'attach-money')}
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.quickActions}>
            <Button
              title="Add User"
              onPress={() => navigation.navigate('AddUser')}
              variant="success"
              style={styles.quickActionButton}
            />
            <Button
              title="View Errands"
              onPress={() => navigation.navigate('Errands')}
              variant="primary"
              style={styles.quickActionButton}
            />
          </View>
        </View>

        {/* Menu Items */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Management</Text>
          <View style={styles.menu}>
            {renderMenuItem('User Management', 'people', () => navigation.navigate('Users'))}
            {renderMenuItem('Errand Management', 'list-alt', () => navigation.navigate('Errands'))}
            {renderMenuItem('Finance', 'attach-money', () => navigation.navigate('Finance'))}
            {renderMenuItem('Pricing', 'settings', () => navigation.navigate('Pricing'))}
            {renderMenuItem('Reports', 'description', () => navigation.navigate('Reports'))}
            {renderMenuItem('Verifications', 'verified-user', () => navigation.navigate('Verifications'), pendingVerifications)}
            {renderMenuItem('Notifications', 'notifications', () => navigation.navigate('Notifications'), unreadCount)}
            {renderMenuItem('Chats', 'chat', () => navigation.navigate('Chats'), unreadChatCount)}
            {renderMenuItem('Analytics', 'trending-up', () => navigation.navigate('Analytics'))}
            {renderMenuItem('Settings', 'settings', () => navigation.navigate('Settings'))}
          </View>
        </View>

        {/* Recent Activity */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          <View style={styles.activityList}>
            {recentActivity.map((activity, index) => (
              <View key={index} style={styles.activityItem}>
                <View style={styles.activityLeft}>
                  <Text style={styles.activityTime}>{activity.time}</Text>
                  <Text style={styles.activityUser}>{activity.user}</Text>
                  <Text style={styles.activityAction}>{activity.action}</Text>
                  <Text style={styles.activityDetails}>{activity.details}</Text>
                </View>
                <View style={[styles.activityStatus, {
                  backgroundColor: activity.status === 'success' ? colors.success + '20' :
                                   activity.status === 'warning' ? colors.warning + '20' :
                                   activity.status === 'error' ? colors.danger + '20' :
                                   colors.info + '20'
                }]}>
                  <Text style={[styles.activityStatusText, {
                    color: activity.status === 'success' ? colors.success :
                           activity.status === 'warning' ? colors.warning :
                           activity.status === 'error' ? colors.danger :
                           colors.info
                  }]}>{activity.status}</Text>
                </View>
              </View>
            ))}
          </View>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: colors.gray,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  onlineStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.gray + '20',
  },
  onlineText: {
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
  },
  subtitle: {
    fontSize: 14,
    color: colors.gray,
    marginTop: 2,
  },
  logoutButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.danger + '20',
    borderRadius: 8,
  },
  logoutText: {
    color: colors.danger,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  statCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderTopWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  statIconText: {
    fontSize: 20,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.dark,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 4,
  },
  statSubtitle: {
    fontSize: 12,
    color: colors.success,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickActionButton: {
    flex: 1,
    marginHorizontal: 8,
  },
  menu: {
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.dark,
  },
  menuItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuArrow: {
    fontSize: 20,
    color: colors.gray,
  },
  activityList: {
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  activityItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  activityLeft: {
    flex: 1,
  },
  activityTime: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 2,
  },
  activityUser: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.dark,
    marginBottom: 2,
  },
  activityAction: {
    fontSize: 14,
    color: colors.primary,
    marginBottom: 2,
  },
  activityDetails: {
    fontSize: 12,
    color: colors.gray,
  },
  activityStatus: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  activityStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  menuIcon: {
    marginRight: 12,
  },
  menuText: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.dark,
    flex: 1,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 20,
    alignItems: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.white,
  },
});

export default DashboardScreen;
