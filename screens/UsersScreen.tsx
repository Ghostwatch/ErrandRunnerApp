import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, off, remove, update, get, push } from 'firebase/database';
import { database, auth } from '../firebaseConfig';
import { User, UserRole } from '../types';
import { colors } from '../constants/colors';
import { logActivity } from '../utils/activityLogger';
import Input from '../components/Input';

const UsersScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'pending' | 'verified' | 'suspended'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        const userRef = ref(database, `users/${user.uid}`);
        onValue(userRef, (snapshot) => {
          if (snapshot.exists()) {
            setCurrentUser({ uid: user.uid, ...snapshot.val() });
          }
        });
      }
    });

    loadUsers();
    return () => {
      const usersRef = ref(database, 'users');
      off(usersRef);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    filterUsers();
  }, [users, searchQuery, selectedRole, selectedStatus]);

  const loadUsers = () => {
    setLoading(true);
    const usersRef = ref(database, 'users');
    onValue(usersRef, (snapshot) => {
      const data = snapshot.val() || {};
      const usersArray = Object.entries(data)
        .map(([uid, userData]) => ({
          ...(userData as User),
          uid,
        }))
        .filter(u => u.role !== 'admin'); // Filter out admins
      
      setUsers(usersArray);
      setLoading(false);
    });
  };

  const filterUsers = () => {
    let filtered = [...users];

    // Filter by role
    if (selectedRole !== 'all') {
      filtered = filtered.filter(user => user.role === selectedRole);
    }

    // Filter by status
    if (selectedStatus !== 'all') {
      filtered = filtered.filter(user => user.status === selectedStatus);
    }

    // Filter by search query
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(user =>
        user.fullName.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.phoneNumber?.toLowerCase().includes(query)
      );
    }

    // Sort by role (Runners first, then Clients)
    filtered.sort((a, b) => {
      if (a.role === b.role) return a.fullName.localeCompare(b.fullName);
      return a.role === 'runner' ? -1 : 1;
    });

    setFilteredUsers(filtered);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadUsers();
      setRefreshing(false);
    }, 1000);
  };

  const handleDeleteUser = (user: User) => {
    Alert.alert(
      'Delete User',
      `Are you sure you want to delete ${user.fullName}? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await remove(ref(database, `users/${user.uid}`));
              Alert.alert('Success', 'User deleted successfully');
            } catch (error) {
              Alert.alert('Error', 'Failed to delete user');
            }
          },
        },
      ]
    );
  };


  const handleToggleUserStatus = (user: User) => {
    let newStatus: 'verified' | 'suspended' | 'pending';
    
    if (user.status === 'suspended' || user.status === 'pending') {
      newStatus = 'verified';
    } else {
      newStatus = 'suspended';
    }

    Alert.alert(
      newStatus === 'suspended' ? 'Suspend User' : 'Unsuspend User',
      `Are you sure you want to ${newStatus === 'suspended' ? 'suspend' : 'unsuspend'} ${user.fullName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await update(ref(database, `users/${user.uid}`), { 
                status: newStatus,
                updatedAt: new Date().toISOString()
              });
              Alert.alert('Success', `User status updated to ${newStatus}`);
            } catch (error) {
              Alert.alert('Error', 'Failed to update user status');
            }
          },
        },
      ]
    );
  };

  const handleVerifyUser = async (user: User) => {
    Alert.alert(
      'Verify User',
      `Are you sure you want to verify ${user.fullName}? This will grant them full access to the platform.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Verify',
          onPress: async () => {
            try {
              // Also update the verification record if it exists
              const verificationRef = ref(database, `verifications/${user.uid}`);
              const vSnap = await get(verificationRef);
              if (vSnap.exists()) {
                await update(verificationRef, { 
                  status: 'verified', 
                  verifiedAt: new Date().toISOString() 
                });
              }

              await update(ref(database, `users/${user.uid}`), { 
                status: 'verified',
                verifiedAt: new Date().toISOString()
              });
              Alert.alert('Success', 'User verified successfully');
            } catch (error) {
              Alert.alert('Error', 'Failed to verify user');
            }
          },
        },
      ]
    );
  };

  const handleFollowUser = async (targetUserId: string) => {
    if (!currentUser) return;
    const currentUid = currentUser.uid;
    const userRef = ref(database, `users/${currentUid}`);
    const targetRef = ref(database, `users/${targetUserId}`);

    try {
      const following = currentUser.following || [];
      const isFollowing = following.includes(targetUserId);
      const newFollowing = isFollowing 
        ? following.filter(id => id !== targetUserId)
        : [...following, targetUserId];
      
      await update(userRef, { following: newFollowing });

      const targetSnapshot = await get(targetRef);
      if (targetSnapshot.exists()) {
        const targetData = targetSnapshot.val() as User;
        const followers = targetData.followers || [];
        const newFollowers = isFollowing
          ? followers.filter(id => id !== currentUid)
          : [...followers, currentUid];
        
        await update(targetRef, { followers: newFollowers });
      }
    } catch (error) {
      console.error('Error following user:', error);
    }
  };

  const handlePromptVerification = async (user: User) => {
    Alert.alert(
      'Prompt Verification',
      `Are you sure you want to prompt ${user.fullName} to provide verification documents? They will be given a 7-day deadline or face suspension.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Prompt',
          onPress: async () => {
            try {
              const deadline = new Date();
              deadline.setDate(deadline.getDate() + 7);
              
              await update(ref(database, `users/${user.uid}`), {
                verificationPromptedAt: new Date().toISOString(),
                verificationDeadline: deadline.toISOString(),
                verificationRequired: true,
              });

              // Send notification
              await push(ref(database, `notifications/${user.uid}`), {
                title: 'Action Required: Verify Your Identity',
                message: `Admin has requested you to provide verification documents (ID, Proof of Residence). Please submit them by ${deadline.toLocaleDateString()} to avoid account suspension.`,
                type: 'verification_prompt',
                deadline: deadline.toISOString(),
                createdAt: new Date().toISOString(),
                read: false,
              });

              // Log Activity
              await logActivity(
                'admin',
                'Administrator',
                'verification_submitted',
                `Prompted ${user.fullName} for identity verification (Deadline: ${deadline.toLocaleDateString()})`
              );

              Alert.alert('Success', 'Verification prompt sent to user.');
            } catch (error) {
              Alert.alert('Error', 'Failed to send prompt.');
            }
          },
        },
      ]
    );
  };

  const handleViewUserAdmin = (user: User) => {
    navigation.navigate('UserDetails', { userId: user.uid });
  };

  const renderUserCard = (user: User) => {
    if (user.uid === currentUser?.uid) return null;

    const roleColors = {
      admin: colors.primary,
      runner: colors.success,
      client: colors.gray,
    };

    const isFollowing = currentUser?.following?.includes(user.uid);

    const statusColors = {
      pending: colors.warning,
      verified: colors.success,
      suspended: colors.danger,
    };

    return (
      <View key={user.uid} style={styles.userCard}>
        <TouchableOpacity 
          style={styles.userInfo}
          onPress={() => currentUser?.role === 'admin' ? handleViewUserAdmin(user) : navigation.navigate('PublicProfile', { userId: user.uid })}
        >
          <View style={[styles.avatar, { backgroundColor: roleColors[user.role] }]}>
            <Text style={styles.avatarText}>
              {user.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
            </Text>
          </View>
          <View style={styles.userDetails}>
            <Text style={styles.userName}>{user.fullName}</Text>
            <View style={styles.userMeta}>
              <View style={[styles.badge, { backgroundColor: roleColors[user.role] + '20' }]}>
                <Text style={[styles.badgeText, { color: roleColors[user.role] }]}>
                  {user.role.toUpperCase()}
                </Text>
              </View>
              <View style={[styles.badge, { backgroundColor: statusColors[user.status || 'pending'] + '20' }]}>
                <Text style={[styles.badgeText, { color: statusColors[user.status || 'pending'] }]}>
                  {(user.status || 'pending').toUpperCase()}
                </Text>
              </View>
              {user.likesCount !== undefined && (
                <View style={styles.likesBadge}>
                  <MaterialIcons name="favorite" size={12} color={colors.danger} />
                  <Text style={styles.likesCountText}>{user.likesCount}</Text>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.userActions}>
          {currentUser?.role === 'admin' ? (
            <View style={styles.adminActions}>
              <TouchableOpacity
                style={[styles.adminActionBtn, { backgroundColor: colors.info + '20' }]}
                onPress={() => navigation.navigate('Finance', { userId: user.uid })}
              >
                <MaterialIcons name="account-balance-wallet" size={20} color={colors.info} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.adminActionBtn, { backgroundColor: colors.primary + '20' }]}
                onPress={() => handlePromptVerification(user)}
              >
                <MaterialIcons name="notification-important" size={20} color={colors.primary} />
              </TouchableOpacity>
              {user.status === 'pending' && (
                <TouchableOpacity
                  style={[styles.adminActionBtn, { backgroundColor: colors.success + '20' }]}
                  onPress={() => handleToggleUserStatus(user)}
                >
                  <MaterialIcons name="check" size={20} color={colors.success} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.adminActionBtn, { backgroundColor: colors.info + '20' }]}
                onPress={() => navigation.navigate('EditUser', { userId: user.uid })}
              >
                <MaterialIcons name="edit" size={20} color={colors.info} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.adminActionBtn, { backgroundColor: (user.status === 'suspended' ? colors.success : colors.warning) + '20' }]}
                onPress={() => handleToggleUserStatus(user)}
              >
                <MaterialIcons 
                  name={user.status === 'suspended' ? "lock-open" : "lock"} 
                  size={20} 
                  color={user.status === 'suspended' ? colors.success : colors.warning} 
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.adminActionBtn, { backgroundColor: colors.danger + '20' }]}
                onPress={() => handleDeleteUser(user)}
              >
                <MaterialIcons name="delete" size={20} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.followBtn, isFollowing && styles.followingBtn]}
              onPress={() => handleFollowUser(user.uid)}
            >
              <Text style={[styles.followBtnText, isFollowing && styles.followingBtnText]}>
                {isFollowing ? 'Following' : 'Follow'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderRoleFilter = (role: UserRole | 'all') => (
    <TouchableOpacity
      key={role}
      style={[styles.filterButton, selectedRole === role && styles.filterButtonActive]}
      onPress={() => setSelectedRole(role)}
    >
      <Text style={[styles.filterButtonText, selectedRole === role && styles.filterButtonTextActive]}>
        {role === 'all' ? 'All' : role.charAt(0).toUpperCase() + role.slice(1)}
      </Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Discover People</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Search and Filters */}
      <View style={styles.searchSection}>
        <Input
          placeholder="Search users by name, email, or phone..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          containerStyle={styles.searchInput}
        />
        {/* Filters */}
        <View style={styles.filtersWrapper}>
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            style={styles.filtersContainer}
            contentContainerStyle={styles.filtersContent}
          >
            {renderRoleFilter('all')}
            {renderRoleFilter('runner')}
            {renderRoleFilter('client')}
          </ScrollView>

          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            style={styles.filtersContainer}
            contentContainerStyle={styles.filtersContent}
          >
            <TouchableOpacity
              style={[styles.statusFilterButton, selectedStatus === 'all' && styles.statusFilterButtonActive]}
              onPress={() => setSelectedStatus('all')}
            >
              <Text style={[styles.filterButtonText, selectedStatus === 'all' && styles.filterButtonTextActive]}>
                All Status
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.statusFilterButton, selectedStatus === 'pending' && styles.statusFilterButtonActive]}
              onPress={() => setSelectedStatus('pending')}
            >
              <View style={styles.statusRow}>
                <MaterialIcons name="pending" size={14} color={selectedStatus === 'pending' ? colors.white : colors.warning} />
                <Text style={[styles.filterButtonText, selectedStatus === 'pending' && styles.filterButtonTextActive]}>
                  Pending
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.statusFilterButton, selectedStatus === 'verified' && styles.statusFilterButtonActive]}
              onPress={() => setSelectedStatus('verified')}
            >
              <View style={styles.statusRow}>
                <MaterialIcons name="verified" size={14} color={selectedStatus === 'verified' ? colors.white : colors.success} />
                <Text style={[styles.filterButtonText, selectedStatus === 'verified' && styles.filterButtonTextActive]}>
                  Verified
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.statusFilterButton, selectedStatus === 'suspended' && styles.statusFilterButtonActive]}
              onPress={() => setSelectedStatus('suspended')}
            >
              <View style={styles.statusRow}>
                <MaterialIcons name="block" size={14} color={selectedStatus === 'suspended' ? colors.white : colors.danger} />
                <Text style={[styles.filterButtonText, selectedStatus === 'suspended' && styles.filterButtonTextActive]}>
                  Suspended
                </Text>
              </View>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>

      {/* Users List */}
      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{users.length}</Text>
            <Text style={styles.statLabel}>Total Users</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>
              {users.filter(u => u.role === 'runner').length}
            </Text>
            <Text style={styles.statLabel}>Runners</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>
              {users.filter(u => u.role === 'client').length}
            </Text>
            <Text style={styles.statLabel}>Clients</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>
              {users.filter(u => u.status === 'verified').length}
            </Text>
            <Text style={styles.statLabel}>Verified</Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loaderText}>Fetching users...</Text>
          </View>
        ) : filteredUsers.length > 0 ? (
          filteredUsers.map(renderUserCard)
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateIcon}>👥</Text>
            <Text style={styles.emptyStateTitle}>No users found</Text>
            <Text style={styles.emptyStateText}>
              {searchQuery || selectedRole !== 'all'
                ? 'Try adjusting your search or filters'
                : 'No users have registered yet'}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      {currentUser?.role === 'admin' && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => navigation.navigate('AddUser')}
        >
          <Text style={styles.fabText}>+</Text>
        </TouchableOpacity>
      )}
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
    paddingVertical: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
  },
  backButton: {
    padding: 4,
  },
  searchSection: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchInput: {
    marginBottom: 16,
  },
  filtersWrapper: {
    gap: 12,
  },
  filtersContainer: {
    marginBottom: 8,
  },
  filtersContent: {
    paddingRight: 20,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.border,
    marginRight: 8,
  },
  statusFilterButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  statusFilterButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  filterButtonActive: {
    backgroundColor: colors.primary,
  },
  filterButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.gray,
  },
  filterButtonTextActive: {
    color: colors.white,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.primary,
  },
  statLabel: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 4,
  },
  userCard: {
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
  userInfo: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 8,
  },
  userMeta: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  userPhone: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 2,
  },
  userAddress: {
    fontSize: 12,
    color: colors.gray,
  },
  userActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  followBtn: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  followingBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  followBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  followingBtnText: {
    color: colors.primary,
  },
  adminActions: {
    flexDirection: 'row',
    gap: 8,
    flex: 1,
    justifyContent: 'flex-end',
  },
  adminActionBtn: {
    padding: 8,
    borderRadius: 10,
    minWidth: 40,
    alignItems: 'center',
  },
  likesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.danger + '10',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 8,
  },
  likesCountText: {
    fontSize: 11,
    color: colors.danger,
    marginLeft: 2,
    fontWeight: '600',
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
  loaderContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loaderText: {
    marginTop: 12,
    color: colors.gray,
    fontSize: 14,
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
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  fabText: {
    color: colors.white,
    fontSize: 24,
    fontWeight: '600',
  },
});

export default UsersScreen;
