import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ref, onValue, off, update } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { User, Errand } from '../types';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';
import * as ImagePicker from 'expo-image-picker';
import { isBiometricEnabled, enableBiometric, disableBiometric, checkBiometricSupport } from '../utils/biometrics';
import { Switch } from 'react-native';

interface UserStats {
  totalErrands: number;
  pendingErrands: number;
  activeErrands: number;
  completedErrands: number;
}

const ProfileScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    phoneNumber: '',
    address: '',
    avatar: '',
  });
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<UserStats>({
    totalErrands: 0,
    pendingErrands: 0,
    activeErrands: 0,
    completedErrands: 0,
  });
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);

  useEffect(() => {
    const initBiometrics = async () => {
      const support = await checkBiometricSupport();
      setBiometricSupported(support.isSupported);
      const enabled = await isBiometricEnabled();
      setBiometricEnabled(enabled);
    };
    initBiometrics();
    const uid = auth.currentUser?.uid;
    if (uid) {
      loadUserData(uid);
    }
    return () => {
      const usersRef = ref(database, `users/${auth.currentUser?.uid}`);
      off(usersRef);
      const errandsRef = ref(database, 'errands');
      off(errandsRef);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadStats();
    }
  }, [currentUser]);

  const loadUserData = async (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const userData = snapshot.val() as User;
        setCurrentUser(userData);
        setFormData({
          fullName: userData.fullName || '',
          phoneNumber: userData.phoneNumber || '',
          address: userData.address || '',
          avatar: userData.avatar || '',
        });
      }
    });
  };

  const loadStats = () => {
    if (!currentUser) return;

    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      const errands = snapshot.val() || {};
      const errandsArray = Object.values(errands) as Errand[];
      
      const userErrands = currentUser.role === 'client' 
        ? errandsArray.filter(e => e.clientId === currentUser.uid)
        : errandsArray.filter(e => e.runnerId === currentUser.uid);
      
      setStats({
        totalErrands: userErrands.length,
        pendingErrands: userErrands.filter(e => e.status === 'pending').length,
        activeErrands: userErrands.filter(e => e.status === 'active').length,
        completedErrands: userErrands.filter(e => e.status === 'completed').length,
      });

      // Set recent activity based on errands
      const sortedErrands = [...userErrands].sort((a, b) => 
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ).slice(0, 3);

      setRecentActivity(sortedErrands.map(e => ({
        time: new Date(e.createdAt).toLocaleDateString(),
        action: e.title,
        details: e.status.toUpperCase(),
        status: e.status === 'completed' ? 'success' : e.status === 'active' ? 'info' : 'warning'
      })));
    });
  };

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'We need camera roll permissions to upload a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      const base64Image = `data:image/jpeg;base64,${result.assets[0].base64}`;
      updateFormData('avatar', base64Image);
      
      // Auto-save the avatar if not in edit mode, or wait for save button
      if (!editMode && currentUser) {
        try {
          setLoading(true);
          await update(ref(database, `users/${currentUser.uid}`), {
            avatar: base64Image,
          });
          Alert.alert('Success', 'Profile picture updated');
        } catch (error) {
          Alert.alert('Error', 'Failed to update profile picture');
        } finally {
          setLoading(false);
        }
      }
    }
  };

  const handleSaveProfile = async () => {
    if (!currentUser) return;

    setLoading(true);
    try {
      await update(ref(database, `users/${currentUser.uid}`), {
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber,
        address: formData.address,
        avatar: formData.avatar,
      });

      setCurrentUser(prev => prev ? { ...prev, ...formData } : null);
      setEditMode(false);
      Alert.alert('Success', 'Profile updated successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const toggleBiometric = async (value: boolean) => {
    if (value) {
      // For enabling, we might need the password. 
      // But since they are already logged in, we can ask for it or just show a message.
      // Ideally, we'd have the password from the login process, but we don't store it in the User object.
      // Let's just alert the user that they should enable it during next login if we don't have credentials.
      Alert.alert(
        'Enable Biometrics',
        'To enable biometrics, please sign out and sign in again using your password. You will be prompted to enable it then.'
      );
    } else {
      await disableBiometric();
      setBiometricEnabled(false);
    }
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

  const renderProfileHeader = () => (
    <View style={styles.profileHeader}>
      <View style={styles.avatarContainer}>
        {formData.avatar ? (
          <Image source={{ uri: formData.avatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <Text style={styles.avatarText}>
              {currentUser?.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
            </Text>
          </View>
        )}
        <TouchableOpacity style={styles.editAvatarButton} onPress={pickImage}>
          <MaterialIcons name="camera-alt" size={16} color={colors.white} />
        </TouchableOpacity>
      </View>
      
      <View style={styles.profileInfo}>
        <Text style={styles.userName}>
          {editMode ? (
            <Input
              value={formData.fullName}
              onChangeText={(value) => updateFormData('fullName', value)}
              style={styles.editInput}
            />
          ) : (
            currentUser?.fullName
          )}
        </Text>
        <Text style={styles.userEmail}>{currentUser?.email}</Text>
        <View style={[styles.roleBadge, { backgroundColor: colors.primary + '20' }]}>
          <Text style={[styles.roleBadgeText, { color: colors.primary }]}>
            {currentUser?.role?.toUpperCase()}
          </Text>
        </View>
        <View style={[styles.statusBadge, { 
          backgroundColor: currentUser?.status === 'verified' 
            ? colors.success + '20' 
            : currentUser?.status === 'pending' 
              ? colors.warning + '20' 
              : colors.danger + '20'
        }]}>
          <Text style={[styles.statusText, { 
            color: currentUser?.status === 'verified' 
              ? colors.success 
              : currentUser?.status === 'pending' 
                ? colors.warning 
                : colors.danger
          }]}>
            {currentUser?.status?.toUpperCase()}
          </Text>
        </View>
      </View>
    </View>
  );

  const renderProfileSection = (title: string, children: React.ReactNode) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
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
        <Text style={styles.title}>My Profile</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.headerButton, { backgroundColor: colors.info + '20' }]}
            onPress={() => setEditMode(!editMode)}
          >
            <Text style={[styles.headerButtonText, { color: colors.info }]}>
              {editMode ? 'Cancel' : 'Edit'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerButton, { backgroundColor: colors.danger + '20' }]}
            onPress={handleLogout}
          >
            <Text style={[styles.headerButtonText, { color: colors.danger }]}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {renderProfileHeader()}

        {renderProfileSection('Contact Information', (
          <View style={styles.infoContainer}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email Address</Text>
              <Text style={styles.infoValue}>{currentUser.email}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Phone Number</Text>
              {editMode ? (
                <Input
                  value={formData.phoneNumber}
                  onChangeText={(value) => updateFormData('phoneNumber', value)}
                  placeholder="Enter phone number"
                  keyboardType="phone-pad"
                  style={styles.editInput}
                />
              ) : (
                <Text style={styles.infoValue}>
                  {formData.phoneNumber || 'Not provided'}
                </Text>
              )}
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Address</Text>
              {editMode ? (
                <Input
                  value={formData.address}
                  onChangeText={(value) => updateFormData('address', value)}
                  placeholder="Enter address"
                  multiline
                  numberOfLines={2}
                  style={styles.editInput}
                />
              ) : (
                <Text style={styles.infoValue}>
                  {formData.address || 'Not provided'}
                </Text>
              )}
            </View>
          </View>
        ))}

        {renderProfileSection('Account Information', (
          <View style={styles.infoContainer}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>User ID</Text>
              <Text style={styles.infoValue}>{currentUser.uid}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Member Since</Text>
              <Text style={styles.infoValue}>
                {new Date(currentUser.createdAt).toLocaleDateString()}
              </Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Account Type</Text>
              <Text style={styles.infoValue}>
                {currentUser.isSuperAdmin ? 'Super Admin' : currentUser.role}
              </Text>
            </View>
          </View>
        ))}

        {renderProfileSection('Statistics', (
          <View style={styles.statsContainer}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{stats.completedErrands}</Text>
              <Text style={styles.statLabel}>Completed</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{currentUser?.followers?.length || 0}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{currentUser?.following?.length || 0}</Text>
              <Text style={styles.statLabel}>Following</Text>
            </View>
          </View>
        ))}

        {recentActivity.length > 0 && renderProfileSection('Recent Activity', (
          <View style={styles.activityContainer}>
            {recentActivity.map((activity, index) => (
              <View key={index} style={styles.activityItem}>
                <View style={[styles.activityDot, { 
                  backgroundColor: activity.status === 'success' ? colors.success : 
                                  activity.status === 'info' ? colors.info : colors.warning 
                }]} />
                <View style={styles.activityInfo}>
                  <Text style={styles.activityAction}>{activity.action}</Text>
                  <Text style={styles.activityDetails}>{activity.details}</Text>
                </View>
                <Text style={styles.activityTime}>{activity.time}</Text>
              </View>
            ))}
          </View>
        ))}

        {/* Wallet Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Wallet & Payments</Text>
          <TouchableOpacity 
            style={styles.walletCard}
            onPress={() => navigation.navigate('PaymentMethods')}
          >
            <View>
              <Text style={styles.walletLabel}>Available Balance</Text>
              <Text style={styles.walletValue}>N$ {(currentUser?.walletBalance || 0).toFixed(2)}</Text>
            </View>
            <View style={styles.walletAction}>
              <Text style={styles.walletActionText}>Manage</Text>
              <MaterialIcons name="chevron-right" size={24} color={colors.white} />
            </View>
          </TouchableOpacity>
        </View>

        {/* Security Section */}
        {biometricSupported && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Security</Text>
            <View style={styles.settingItem}>
              <View style={styles.settingInfo}>
                <MaterialIcons name="fingerprint" size={24} color={colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingLabel}>Biometric Login</Text>
                  <Text style={styles.settingDescription}>Use FaceID or Fingerprint to sign in</Text>
                </View>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={toggleBiometric}
                trackColor={{ false: colors.gray + '40', true: colors.primary + '40' }}
                thumbColor={biometricEnabled ? colors.primary : colors.white}
              />
            </View>
          </View>
        )}

        {editMode && (
          <View style={styles.actions}>
            <Button
              title="Save Changes"
              onPress={handleSaveProfile}
              loading={loading}
              style={styles.saveButton}
            />
          </View>
        )}

        {/* Settings Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Security & Preferences</Text>
          
          {biometricSupported && (
            <View style={styles.settingItem}>
              <View style={styles.settingInfo}>
                <View style={styles.settingLabelRow}>
                  <MaterialIcons name="fingerprint" size={20} color={colors.primary} />
                  <Text style={styles.settingLabel}>Biometric Login</Text>
                </View>
                <Text style={styles.settingDesc}>Use FaceID or Fingerprint to secure your account</Text>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={toggleBiometric}
                trackColor={{ false: colors.border, true: colors.primary + '40' }}
                thumbColor={biometricEnabled ? colors.primary : colors.gray}
              />
            </View>
          )}

          <TouchableOpacity 
            style={styles.settingItem}
            onPress={() => navigation.navigate('ChangePassword')}
          >
            <View style={styles.settingInfo}>
              <View style={styles.settingLabelRow}>
                <MaterialIcons name="lock-outline" size={20} color={colors.primary} />
                <Text style={styles.settingLabel}>Change Password</Text>
              </View>
              <Text style={styles.settingDesc}>Update your account password</Text>
            </View>
            <MaterialIcons name="chevron-right" size={24} color={colors.gray} />
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Button
            title="Logout"
            onPress={handleLogout}
            variant="outline"
            style={styles.logoutButton}
            icon={<MaterialIcons name="logout" size={20} color={colors.danger} />}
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
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  headerButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  profileHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 16,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.white,
  },
  editAvatarButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  profileInfo: {
    alignItems: 'center',
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 8,
  },
  roleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 8,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  section: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
  },
  infoContainer: {
    gap: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  infoLabel: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 14,
    color: colors.dark,
    flex: 1,
    textAlign: 'right',
  },
  editInput: {
    flex: 1,
    textAlign: 'right',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: colors.gray,
  },
  activityContainer: {
    gap: 16,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  activityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  activityInfo: {
    flex: 1,
  },
  activityAction: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.dark,
  },
  activityDetails: {
    fontSize: 12,
    color: colors.gray,
  },
  activityTime: {
    fontSize: 12,
    color: colors.gray,
  },
  actions: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: colors.gray,
  },
  actions: {
    marginTop: 24,
  },
  saveButton: {
    // Primary button style (default)
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  settingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  settingText: {
    marginLeft: 12,
    flex: 1,
  },
  walletContainer: {
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 12,
  },
  walletCard: {
    backgroundColor: colors.primary,
    padding: 20,
    borderRadius: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  walletLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
  },
  walletValue: {
    color: colors.white,
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 5,
  },
  walletAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  walletActionText: {
    color: colors.white,
    fontWeight: 'bold',
    marginRight: 5,
  },
  walletHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  walletLabel: {
    fontSize: 12,
    color: colors.gray,
    fontWeight: '600',
  },
  walletBalance: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.dark,
  },
  depositBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 4,
  },
  depositBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  pendingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning + '15',
    padding: 8,
    borderRadius: 8,
    marginBottom: 16,
    gap: 6,
  },
  pendingText: {
    fontSize: 12,
    color: colors.warning,
    fontWeight: '700',
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 12,
    marginTop: 8,
  },
  walletValue: {
    color: colors.white,
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 5,
  },
  walletAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  walletActionText: {
    color: colors.white,
    fontWeight: 'bold',
    marginRight: 5,
  },
  noCardsText: {
    fontSize: 12,
    color: colors.gray,
    fontStyle: 'italic', 
    marginBottom: 12,
  },
  connectCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: 10,
    gap: 8,
  },
  connectCardText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
  },
  settingDescription: {
    fontSize: 12,
    color: colors.gray,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  settingInfo: {
    flex: 1,
    marginRight: 16,
  },
  settingLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
  },
  settingDesc: {
    fontSize: 13,
    color: colors.gray,
  },
  footer: {
    marginTop: 8,
    marginBottom: 24,
  },
  logoutButton: {
    borderColor: colors.danger,
  },
});

export default ProfileScreen;
