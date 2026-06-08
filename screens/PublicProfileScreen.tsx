import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, off, push, set, get, runTransaction, update } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { User, Errand } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';

const PublicProfileScreen: React.FC<{ route: any; navigation: any }> = ({ route, navigation }) => {
  const { userId } = route.params;
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [completedErrands, setCompletedErrands] = useState<Errand[]>([]);
  const [activeErrands, setActiveErrands] = useState<Errand[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        const currentUserRef = ref(database, `users/${fbUser.uid}`);
        onValue(currentUserRef, (snapshot) => {
          if (snapshot.exists()) {
            setCurrentUser({ uid: fbUser.uid, ...snapshot.val() });
          }
        });
      }
    });

    const userRef = ref(database, `users/${userId}`);
    const unsubscribeUser = onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setUser({ uid: userId, ...snapshot.val() });
      }
      setLoading(false);
    });

    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      const data = snapshot.val() || {};
      const errands = Object.values(data) as Errand[];
      
      const completed = errands
        .filter(e => (e.runnerId === userId || e.clientId === userId) && e.status === 'completed')
        .sort((a, b) => new Date(b.completedAt || b.createdAt).getTime() - new Date(a.completedAt || a.createdAt).getTime());
      
      const active = errands
        .filter(e => (e.runnerId === userId || e.clientId === userId) && e.status === 'active')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      setCompletedErrands(completed.slice(0, 3));
      setActiveErrands(active.slice(0, 3));
    });

    return () => {
      off(userRef);
      off(errandsRef);
      unsubscribeAuth();
    };
  }, [userId]);

  const handleFollow = async () => {
    if (!currentUser || !user) return;
    const currentUid = currentUser.uid;
    const targetUid = userId;
    const currentUserRef = ref(database, `users/${currentUid}`);
    const targetUserRef = ref(database, `users/${targetUid}`);

    try {
      const following = currentUser.following || [];
      const isFollowing = following.includes(targetUid);
      
      const newFollowing = isFollowing 
        ? following.filter(id => id !== targetUid)
        : [...following, targetUid];
      
      await update(currentUserRef, { following: newFollowing });

      const followers = user.followers || [];
      const newFollowers = isFollowing
        ? followers.filter(id => id !== currentUid)
        : [...followers, currentUid];
      
      await update(targetUserRef, { followers: newFollowers });

      // Send notification to target user if being followed
      if (!isFollowing) {
        await push(ref(database, `notifications/${targetUid}`), {
          title: 'New Follower',
          message: `${currentUser.fullName} is now following you!`,
          type: 'new_follower',
          followerId: currentUid,
          createdAt: new Date().toISOString(),
          read: false,
        });
      }
    } catch (error) {
      console.error('Error following user:', error);
    }
  };

  const handleLikeErrand = async (errandId: string) => {
    if (!auth.currentUser) return;
    const currentUid = auth.currentUser.uid;
    const errandRef = ref(database, `errands/${errandId}`);

    try {
      await runTransaction(errandRef, (currentData) => {
        if (currentData) {
          if (!currentData.likes) {
            currentData.likes = [];
          }
          const index = currentData.likes.indexOf(currentUid);
          if (index === -1) {
            currentData.likes.push(currentUid);
          } else {
            currentData.likes.splice(index, 1);
          }
        }
        return currentData;
      });

      // Update runner's total likes count
      const runnerRef = ref(database, `users/${userId}`);
      await runTransaction(runnerRef, (currentData) => {
        if (currentData) {
          const allErrands = [...completedErrands, ...activeErrands];
          const errand = allErrands.find(e => e.id === errandId);
          const wasLiked = errand?.likes?.includes(currentUid);
          const likesCount = (currentData.likesCount || 0) + (wasLiked ? -1 : 1);
          currentData.likesCount = Math.max(0, likesCount);
        }
        return currentData;
      });
    } catch (error) {
      console.error('Error liking errand:', error);
    }
  };

  const handleStartChat = async () => {
    if (!auth.currentUser || !user) return;
    
    const currentUid = auth.currentUser.uid;
    const chatRef = ref(database, 'chats');
    const snapshot = await get(chatRef);
    const chats = snapshot.val() || {};
    
    // Check if chat already exists
    let existingChatId = null;
    Object.entries(chats).forEach(([id, chat]: [string, any]) => {
      if (chat.participants.includes(currentUid) && chat.participants.includes(userId)) {
        existingChatId = id;
      }
    });

    if (existingChatId) {
      navigation.navigate('Chat', { chatId: existingChatId, otherUserName: user.fullName });
    } else {
      const newChatRef = push(chatRef);
      const currentUserSnapshot = await get(ref(database, `users/${currentUid}`));
      const currentUserData = currentUserSnapshot.val();

      const chatData = {
        participants: [currentUid, userId],
        participantNames: {
          [currentUid]: currentUserData.fullName,
          [userId]: user.fullName
        },
        participantAvatars: {
          [currentUid]: currentUserData.avatar || '',
          [userId]: user.avatar || ''
        },
        createdAt: new Date().toISOString()
      };
      await set(newChatRef, chatData);
      navigation.navigate('Chat', { chatId: newChatRef.key, otherUserName: user.fullName });
    }
  };

  const handleRate = async (newRating: number) => {
    if (!auth.currentUser || !user) return;
    const currentUid = auth.currentUser.uid;
    const targetUid = userId;
    const ratingRef = ref(database, `ratings/${targetUid}/${currentUid}`);

    try {
      await set(ratingRef, {
        rating: newRating,
        timestamp: new Date().toISOString(),
      });

      // Recalculate average rating
      const allRatingsRef = ref(database, `ratings/${targetUid}`);
      const snapshot = await get(allRatingsRef);
      if (snapshot.exists()) {
        const ratings = Object.values(snapshot.val()) as any[];
        const sum = ratings.reduce((acc, curr) => acc + curr.rating, 0);
        const avg = sum / ratings.length;
        
        await update(ref(database, `users/${targetUid}`), {
          rating: avg,
          ratingCount: ratings.length,
        });
      }

      Alert.alert('Success', 'Rating submitted!');
    } catch (error) {
      console.error('Error rating user:', error);
      Alert.alert('Error', 'Failed to submit rating');
    }
  };

  const renderStars = (rating: number = 0, interactive = false) => {
    return (
      <View style={styles.starsContainer}>
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity 
            key={star} 
            disabled={!interactive}
            onPress={() => handleRate(star)}
          >
            <MaterialIcons 
              name={star <= rating ? "star" : "star-border"} 
              size={interactive ? 32 : 16} 
              color="#FFD700" 
            />
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.errorContainer}>
        <Text>User not found</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.profileHero}>
          {user.avatar ? (
            <Image source={{ uri: user.avatar }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Text style={styles.avatarText}>{user.fullName[0]}</Text>
            </View>
          )}
          <Text style={styles.userName}>{user.fullName}</Text>
          
          <View style={styles.ratingInfo}>
            {renderStars(user.rating || 0)}
            <Text style={styles.ratingCount}>({user.ratingCount || 0} reviews)</Text>
          </View>

          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{user.role.toUpperCase()}</Text>
          </View>
          
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{completedErrands.length}</Text>
              <Text style={styles.statLabel}>Completed</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{user.followers?.length || 0}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{user.following?.length || 0}</Text>
              <Text style={styles.statLabel}>Following</Text>
            </View>
          </View>

          {auth.currentUser?.uid !== userId && (
            <View style={styles.ratingSection}>
              <Text style={styles.rateTitle}>Rate this user</Text>
              {renderStars(0, true)}
            </View>
          )}

          {auth.currentUser?.uid !== userId && (
            <View style={styles.actionButtons}>
              <Button 
                title={currentUser?.following?.includes(userId) ? "Unfollow" : "Follow"} 
                onPress={handleFollow}
                style={[
                  styles.followButton,
                  currentUser?.following?.includes(userId) && styles.unfollowButton
                ]}
                variant={currentUser?.following?.includes(userId) ? "outline" : "solid"}
              />
              <Button 
                title="Message" 
                onPress={handleStartChat}
                style={styles.messageButton}
                icon={<MaterialIcons name="chat" size={20} color={colors.white} />}
              />
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Active Errands</Text>
          {activeErrands.length > 0 ? (
            activeErrands.map(errand => (
              <TouchableOpacity 
                key={errand.id} 
                style={styles.errandCard}
                onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
              >
                <View style={styles.errandHeader}>
                  <Text style={styles.errandTitle}>{errand.title}</Text>
                  <View style={styles.activeBadge}>
                    <Text style={styles.activeBadgeText}>ACTIVE</Text>
                  </View>
                </View>
                <Text style={styles.errandDate}>{errand.location}</Text>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.emptyText}>No active errands at the moment.</Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Completed Errands</Text>
          {completedErrands.length > 0 ? (
            completedErrands.map(errand => (
              <TouchableOpacity 
                key={errand.id} 
                style={styles.errandCard}
                onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
              >
                <View style={styles.errandHeader}>
                  <Text style={styles.errandTitle}>{errand.title}</Text>
                  <TouchableOpacity 
                    style={styles.likeBadge} 
                    onPress={() => handleLikeErrand(errand.id)}
                  >
                    <MaterialIcons 
                      name={errand.likes?.includes(auth.currentUser?.uid || '') ? "favorite" : "favorite-border"} 
                      size={16} 
                      color={colors.danger} 
                    />
                    <Text style={styles.likeCount}>{errand.likes?.length || 0}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.errandDate}>{new Date(errand.completedAt || errand.createdAt).toLocaleDateString()}</Text>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.emptyText}>No completed errands yet.</Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FE',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.white,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
  },
  content: {
    flex: 1,
  },
  profileHero: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: colors.white,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 16,
  },
  avatarPlaceholder: {
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: colors.white,
    fontSize: 40,
    fontWeight: '700',
  },
  ratingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  ratingCount: {
    fontSize: 14,
    color: colors.gray,
  },
  starsContainer: {
    flexDirection: 'row',
    gap: 4,
  },
  ratingSection: {
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    width: '100%',
  },
  rateTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.gray,
    marginBottom: 8,
  },
  userName: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    width: '100%',
  },
  followButton: {
    flex: 1,
  },
  unfollowButton: {
    borderColor: colors.primary,
  },
  messageButton: {
    flex: 1,
  },
  activeBadge: {
    backgroundColor: colors.info + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  activeBadgeText: {
    fontSize: 10,
    color: colors.info,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 14,
    color: colors.gray,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 20,
  },
  roleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.primary + '20',
    marginBottom: 20,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  statItem: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
  },
  statLabel: {
    fontSize: 12,
    color: colors.gray,
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: colors.border,
  },
  messageButton: {
    width: '60%',
  },
  section: {
    padding: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  infoCard: {
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 16,
    gap: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoText: {
    fontSize: 14,
    color: colors.dark,
  },
  errandCard: {
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
  },
  errandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  errandTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
  },
  likeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.danger + '10',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  likeCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  errandDate: {
    fontSize: 12,
    color: colors.gray,
  },
  emptyText: {
    textAlign: 'center',
    color: colors.gray,
    marginTop: 20,
  },
});

export default PublicProfileScreen;