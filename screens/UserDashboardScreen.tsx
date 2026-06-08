import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Switch,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons, FontAwesome5 } from '@expo/vector-icons';
import { ref, onValue, off, update, get, push } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { User, Errand } from '../types';
import { colors } from '../constants/colors';

const UserDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [availableCount, setAvailableCount] = useState(0);
  const [activeErrands, setActiveErrands] = useState<Errand[]>([]);
  const [latestPendingErrands, setLatestPendingErrands] = useState<Errand[]>([]);
  const [featuredUsers, setFeaturedUsers] = useState<User[]>([]);
  const [recommendedRunners, setRecommendedRunners] = useState<User[]>([]);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      loadUserData(uid);
    }
    return () => {
      const uid = auth.currentUser?.uid;
      if (uid) {
        const userRef = ref(database, `users/${uid}`);
        off(userRef);
      }
      const errandsRef = ref(database, 'errands');
      off(errandsRef);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      setIsOnline(currentUser.isOnline || false);
      loadHubData();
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

  const loadHubData = () => {
    if (!currentUser) return;

    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      const errands = snapshot.val() || {};
      const errandsArray = Object.values(errands) as Errand[];
      
      const pendingErrands = errandsArray
        .filter(e => e.status === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      
      setLatestPendingErrands(pendingErrands.slice(0, 2));
      setAvailableCount(pendingErrands.length);

      if (currentUser.role === 'runner') {
        setActiveErrands(errandsArray.filter(e => e.runnerId === currentUser.uid && e.status === 'active'));
      } else {
        setActiveErrands(errandsArray.filter(e => e.clientId === currentUser.uid && e.status === 'active'));
        
        // Load recommended runners
        const usersRef = ref(database, 'users');
        onValue(usersRef, (userSnapshot) => {
          const users = userSnapshot.val() || {};
          const usersArray = Object.values(users) as User[];
          
          const runners = usersArray
            .filter(u => u.role === 'runner' && u.status === 'verified' && u.isOnline)
            .sort((a, b) => {
              const scoreA = (a.completedCount || 0) * 2 + (a.likesCount || 0);
              const scoreB = (b.completedCount || 0) * 2 + (b.likesCount || 0);
              return scoreB - scoreA;
            })
            .slice(0, 5);
          setRecommendedRunners(runners);

          // Featured users (mix of clients and runners, excluding current user)
          const others = usersArray
            .filter(u => u.uid !== currentUser.uid)
            .sort(() => 0.5 - Math.random())
            .slice(0, 3);
          setFeaturedUsers(others);
        }, { onlyOnce: true });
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
      setIsOnline(!value);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadHubData();
    setTimeout(() => setRefreshing(false), 1000);
  };

  const handleFollowUser = async (targetUserId: string) => {
    if (!currentUser) return;
    const currentUid = currentUser.uid;
    const userRef = ref(database, `users/${currentUid}`);
    const targetRef = ref(database, `users/${targetUserId}`);

    try {
      // Update current user's following list
      const following = currentUser.following || [];
      const isFollowing = following.includes(targetUserId);
      const newFollowing = isFollowing 
        ? following.filter(id => id !== targetUserId)
        : [...following, targetUserId];
      
      await update(userRef, { following: newFollowing });

      // Update target user's followers list
      const targetSnapshot = await get(targetRef);
      if (targetSnapshot.exists()) {
        const targetData = targetSnapshot.val() as User;
        const followers = targetData.followers || [];
        const newFollowers = isFollowing
          ? followers.filter(id => id !== currentUid)
          : [...followers, currentUid];
        
        await update(targetRef, { followers: newFollowers });

        // Send notification to target user if being followed
        if (!isFollowing) {
          await push(ref(database, `notifications/${targetUserId}`), {
            title: 'New Follower',
            message: `${currentUser.fullName} is now following you!`,
            type: 'new_follower',
            followerId: currentUid,
            createdAt: new Date().toISOString(),
            read: false,
          });
        }
      }

      Alert.alert('Success', isFollowing ? 'Unfollowed user' : 'Following user');
    } catch (error) {
      console.error('Error following user:', error);
      Alert.alert('Error', 'Failed to update follow status');
    }
  };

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
      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Eye-catching Hero Section */}
        <View style={styles.hero}>
          <View style={styles.heroContent}>
            <View>
              <Text style={styles.greeting}>Hello, {currentUser.fullName.split(' ')[0]}! 👋</Text>
              <Text style={styles.heroTitle}>
                {currentUser.role === 'runner' ? 'Ready to earn today?' : 'Need something done?'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
              {currentUser.avatar ? (
                <Image source={{ uri: currentUser.avatar }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarText}>{currentUser.fullName[0]}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {currentUser.verificationRequired && !currentUser.verificationSubmittedAt && (
            <TouchableOpacity 
              style={styles.verificationBanner}
              onPress={() => navigation.navigate('VerificationRequired')}
            >
              <View style={styles.verificationIcon}>
                <MaterialIcons name="security" size={24} color={colors.warning} />
              </View>
              <View style={styles.verificationContent}>
                <Text style={styles.verificationTitle}>Verify Your Identity</Text>
                <Text style={styles.verificationSubtitle}>Complete verification to keep using all features.</Text>
              </View>
              <MaterialIcons name="chevron-right" size={24} color={colors.gray} />
            </TouchableOpacity>
          )}

          {currentUser.role === 'runner' && (
            <View style={styles.statusBanner}>
              <View style={styles.statusInfo}>
                <View style={[styles.statusDot, { backgroundColor: isOnline ? colors.success : colors.gray }]} />
                <Text style={styles.statusLabel}>You are {isOnline ? 'Online' : 'Offline'}</Text>
              </View>
              <Switch
                value={isOnline}
                onValueChange={toggleOnlineStatus}
                trackColor={{ false: colors.gray + '40', true: colors.success + '40' }}
                thumbColor={isOnline ? colors.success : colors.white}
              />
            </View>
          )}
        </View>

        {/* Action Grid */}
        <View style={styles.grid}>
          {currentUser.role === 'runner' ? (
            <>
              <TouchableOpacity 
                style={[styles.card, { backgroundColor: colors.primary }]}
                onPress={() => navigation.navigate('AvailableErrands')}
              >
                <View style={styles.cardIcon}>
                  <MaterialIcons name="search" size={32} color={colors.white} />
                </View>
                <Text style={styles.cardTitle}>Find Errands</Text>
                <Text style={styles.cardSubtitle}>{availableCount} jobs available now</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.card, { backgroundColor: colors.info }]}
                onPress={() => navigation.navigate('MyErrands')}
              >
                <View style={styles.cardIcon}>
                  <MaterialIcons name="assignment" size={32} color={colors.white} />
                </View>
                <Text style={styles.cardTitle}>My Tasks</Text>
                <Text style={styles.cardSubtitle}>{activeErrands.length} active jobs</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity 
                style={[styles.card, { backgroundColor: colors.primary }]}
                onPress={() => navigation.navigate('PostErrand')}
              >
                <View style={styles.cardIcon}>
                  <MaterialIcons name="add-circle" size={32} color={colors.white} />
                </View>
                <Text style={styles.cardTitle}>Post Errand</Text>
                <Text style={styles.cardSubtitle}>Get help in minutes</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.card, { backgroundColor: colors.info }]}
                onPress={() => navigation.navigate('MyErrands')}
              >
                <View style={styles.cardIcon}>
                  <MaterialIcons name="assignment" size={32} color={colors.white} />
                </View>
                <Text style={styles.cardTitle}>Track Errands</Text>
                <Text style={styles.cardSubtitle}>{activeErrands.length} ongoing</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Latest Errands Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Latest Errands</Text>
            <TouchableOpacity onPress={() => navigation.navigate('AvailableErrands')}>
              <Text style={styles.viewAll}>View All Errands</Text>
            </TouchableOpacity>
          </View>
          {latestPendingErrands.length > 0 ? (
            latestPendingErrands.map((errand, index) => (
              <TouchableOpacity 
                key={errand.id || `pending-${index}`} 
                style={styles.errandItem}
                onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
              >
                <View style={styles.errandInfo}>
                  <Text style={styles.errandTitle}>{errand.title}</Text>
                  <Text style={styles.errandCategory}>{errand.category}</Text>
                </View>
                <Text style={styles.errandAmount}>N${errand.amount}</Text>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.emptyText}>No errands available at the moment.</Text>
          )}
        </View>

        {/* Featured Users Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Discover People</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Users')}>
              <Text style={styles.viewAll}>View All Users</Text>
            </TouchableOpacity>
          </View>
          {featuredUsers.map((user, index) => (
            <View key={user.uid || `user-${index}`} style={styles.userListItem}>
              <TouchableOpacity 
                style={styles.userListInfo}
                onPress={() => navigation.navigate('PublicProfile', { userId: user.uid })}
              >
                {user.avatar ? (
                  <Image source={{ uri: user.avatar }} style={styles.userListAvatar} />
                ) : (
                  <View style={[styles.userListAvatar, styles.avatarPlaceholderSmall]}>
                    <Text style={styles.avatarTextSmall}>{user.fullName[0]}</Text>
                  </View>
                )}
                <View>
                  <Text style={styles.userListName}>{user.fullName}</Text>
                  <Text style={styles.userListRole}>{user.role.toUpperCase()}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[
                  styles.followButton,
                  currentUser.following?.includes(user.uid) && styles.followingButton
                ]}
                onPress={() => handleFollowUser(user.uid)}
              >
                <Text style={[
                  styles.followButtonText,
                  currentUser.following?.includes(user.uid) && styles.followingButtonText
                ]}>
                  {currentUser.following?.includes(user.uid) ? 'Following' : 'Follow'}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>

        {/* Active Errands Highlight */}
        {activeErrands.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Active Now</Text>
              <TouchableOpacity onPress={() => navigation.navigate('MyErrands')}>
                <Text style={styles.viewAll}>View All</Text>
              </TouchableOpacity>
            </View>
            {activeErrands.map((errand, index) => (
              <TouchableOpacity 
                key={errand.id || `active-${index}`} 
                style={styles.activeCard}
                onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
              >
                <View style={styles.activeIcon}>
                  <MaterialIcons name="directions-run" size={24} color={colors.primary} />
                </View>
                <View style={styles.activeInfo}>
                  <Text style={styles.activeTitle}>{errand.title}</Text>
                  <Text style={styles.activeLocation}>📍 {errand.location}</Text>
                </View>
                <MaterialIcons name="chevron-right" size={24} color={colors.gray} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Promo/Tips Section */}
        <View style={styles.promoCard}>
          <View style={styles.promoContent}>
            <Text style={styles.promoTitle}>
              {currentUser.role === 'runner' ? 'Earn More Tips!' : 'Safe & Secure'}
            </Text>
            <Text style={styles.promoText}>
              {currentUser.role === 'runner' 
                ? 'Complete tasks faster to boost your rating and earn extra tips.' 
                : 'All our runners are verified with identity documents for your safety.'}
            </Text>
          </View>
          <MaterialIcons 
            name={currentUser.role === 'runner' ? "trending-up" : "verified-user"} 
            size={48} 
            color={colors.primary + '40'} 
          />
        </View>

        {/* Recommended Runners for Clients */}
        {currentUser.role === 'client' && recommendedRunners.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recommended Runners</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recommendedScroll}>
              {recommendedRunners.map((runner, index) => (
                <TouchableOpacity 
                  key={runner.uid || `runner-${index}`} 
                  style={styles.runnerCard}
                  onPress={() => navigation.navigate('PublicProfile', { userId: runner.uid })}
                >
                  {runner.avatar ? (
                    <Image source={{ uri: runner.avatar }} style={styles.runnerAvatar} />
                  ) : (
                    <View style={styles.runnerAvatarPlaceholder}>
                      <Text style={styles.runnerAvatarText}>{runner.fullName[0]}</Text>
                    </View>
                  )}
                  <Text style={styles.runnerName} numberOfLines={1}>{runner.fullName.split(' ')[0]}</Text>
                  <View style={styles.runnerStats}>
                    <MaterialIcons name="star" size={14} color="#FFD700" />
                    <Text style={styles.runnerLikes}>{runner.likesCount || 0}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FE',
  },
  content: {
    flex: 1,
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
  hero: {
    padding: 24,
    paddingTop: 12,
  },
  heroContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  greeting: {
    fontSize: 16,
    color: colors.gray,
    fontWeight: '500',
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.dark,
    width: '80%',
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: colors.white,
  },
  avatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  avatarText: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '700',
  },
  statusBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  statusInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.dark,
  },
  verificationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning + '15',
    padding: 16,
    borderRadius: 20,
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.warning + '30',
  },
  verificationIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  verificationContent: {
    flex: 1,
  },
  verificationTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.dark,
  },
  verificationSubtitle: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    padding: 24,
    paddingTop: 0,
    gap: 16,
  },
  card: {
    flex: 1,
    padding: 20,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 5,
  },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  cardTitle: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  cardSubtitle: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
    fontWeight: '500',
  },
  section: {
    padding: 24,
    paddingTop: 0,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
  },
  viewAll: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  activeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 20,
    marginBottom: 12,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  activeIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeInfo: {
    flex: 1,
  },
  activeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  activeLocation: {
    fontSize: 13,
    color: colors.gray,
  },
  promoCard: {
    margin: 24,
    marginTop: 0,
    padding: 24,
    backgroundColor: colors.white,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  promoContent: {
    flex: 1,
  },
  promoTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 4,
  },
  promoText: {
    fontSize: 13,
    color: colors.gray,
    lineHeight: 18,
  },
  recommendedScroll: {
    paddingRight: 20,
    gap: 12,
  },
  runnerCard: {
    backgroundColor: colors.white,
    padding: 12,
    borderRadius: 16,
    alignItems: 'center',
    width: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  runnerAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginBottom: 8,
  },
  runnerAvatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  runnerAvatarText: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '700',
  },
  runnerName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.dark,
  },
  runnerStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  runnerLikes: {
    fontSize: 12,
    color: colors.gray,
    marginLeft: 2,
  },
  errandItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  errandInfo: {
    flex: 1,
  },
  errandTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
  },
  errandCategory: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 2,
  },
  errandAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.success,
  },
  userListItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  userListInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  userListAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 12,
  },
  avatarPlaceholderSmall: {
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarTextSmall: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '700',
  },
  userListName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.dark,
  },
  userListRole: {
    fontSize: 10,
    color: colors.gray,
    fontWeight: '700',
  },
  followButton: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: colors.primary,
  },
  followingButton: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  followButtonText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  followingButtonText: {
    color: colors.primary,
  },
  emptyText: {
    textAlign: 'center',
    color: colors.gray,
    marginVertical: 10,
    fontStyle: 'italic',
  },
});

export default UserDashboardScreen;
