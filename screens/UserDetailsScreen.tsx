import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, update, remove } from 'firebase/database';
import { database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Button from '../components/Button';
import { User } from '../types';

interface UserDetailsScreenProps {
  route: {
    params: {
      userId: string;
    };
  };
  navigation: any;
}

const UserDetailsScreen: React.FC<UserDetailsScreenProps> = ({ route, navigation }) => {
  const { userId } = route.params;
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);

  useEffect(() => {
    const userRef = ref(database, `users/${userId}`);
    const unsubscribe = onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setUser({ uid: userId, ...snapshot.val() });
      }
      setLoading(false);
    });

    return unsubscribe;
  }, [userId]);

  const handleToggleVerification = async () => {
    if (!user) return;

    setUpdating(true);
    try {
      await update(ref(database, `users/${userId}`), {
        verified: !user.verified,
      });
      Alert.alert(
        'Success',
        `User ${user.verified ? 'unverified' : 'verified'} successfully`
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to update verification status');
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!user) return;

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
              await remove(ref(database, `users/${userId}`));
              Alert.alert('Success', 'User deleted successfully');
              navigation.goBack();
            } catch (error) {
              Alert.alert('Error', 'Failed to delete user');
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading user details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <MaterialIcons name="error" size={60} color={colors.danger} />
          <Text style={styles.errorText}>User not found</Text>
          <Button title="Go Back" onPress={() => navigation.goBack()} style={styles.backButton} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.avatar}>
            <MaterialIcons name="person" size={60} color={colors.white} />
          </View>
          <Text style={styles.userName}>{user.fullName}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{user.role.toUpperCase()}</Text>
          </View>
          {user.verified ? (
            <View style={styles.verifiedBadge}>
              <MaterialIcons name="verified" size={16} color={colors.success} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : (
            <View style={styles.unverifiedBadge}>
              <MaterialIcons name="pending" size={16} color={colors.warning} />
              <Text style={styles.unverifiedText}>Pending Verification</Text>
            </View>
          )}
        </View>

        {/* User Details */}
        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>User Information</Text>

          <View style={styles.detailRow}>
            <MaterialIcons name="email" size={24} color={colors.primary} />
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Email</Text>
              <Text style={styles.detailValue}>{user.email}</Text>
            </View>
          </View>

          <View style={styles.detailRow}>
            <MaterialIcons name="phone" size={24} color={colors.primary} />
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Phone Number</Text>
              <Text style={styles.detailValue}>{user.phoneNumber}</Text>
            </View>
          </View>

          <View style={styles.detailRow}>
            <MaterialIcons name="location-on" size={24} color={colors.primary} />
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Address</Text>
              <Text style={styles.detailValue}>{user.address}</Text>
            </View>
          </View>

          {user.vehicleType && (
            <View style={styles.detailRow}>
              <MaterialIcons name="directions-car" size={24} color={colors.primary} />
              <View style={styles.detailContent}>
                <Text style={styles.detailLabel}>Vehicle Type</Text>
                <Text style={styles.detailValue}>
                  {user.vehicleType.replace('_', ' ').toUpperCase()}
                </Text>
              </View>
            </View>
          )}

          <View style={styles.detailRow}>
            <MaterialIcons name="calendar-today" size={24} color={colors.primary} />
            <View style={styles.detailContent}>
              <Text style={styles.detailLabel}>Joined Date</Text>
              <Text style={styles.detailValue}>
                {new Date(user.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </View>

          {/* Verification Documents for Admin */}
          {(user.identityDocs || user.residenceDoc) && (
            <View style={styles.verificationSection}>
              <Text style={styles.sectionSubTitle}>Identity Verification</Text>
              
              <View style={styles.docsGrid}>
                {user.identityDocs?.front && (
                  <TouchableOpacity 
                    style={styles.docItem}
                    onPress={() => setPreviewDoc(user.identityDocs?.front || null)}
                  >
                    <Image source={{ uri: user.identityDocs.front }} style={styles.docImage} />
                    <Text style={styles.docLabel}>ID Front</Text>
                  </TouchableOpacity>
                )}
                {user.identityDocs?.back && (
                  <TouchableOpacity 
                    style={styles.docItem}
                    onPress={() => setPreviewDoc(user.identityDocs?.back || null)}
                  >
                    <Image source={{ uri: user.identityDocs.back }} style={styles.docImage} />
                    <Text style={styles.docLabel}>ID Back</Text>
                  </TouchableOpacity>
                )}
                {user.residenceDoc && (
                  <TouchableOpacity 
                    style={styles.docItem}
                    onPress={() => setPreviewDoc(user.residenceDoc || null)}
                  >
                    <Image source={{ uri: user.residenceDoc }} style={styles.docImage} />
                    <Text style={styles.docLabel}>Residence</Text>
                  </TouchableOpacity>
                )}
              </View>

              {user.bankDetails && (
                <View style={styles.bankInfo}>
                  <Text style={styles.sectionSubTitle}>Bank Payout Details</Text>
                  <View style={styles.bankCard}>
                    <Text style={styles.bankText}>Bank: {user.bankDetails.bankName}</Text>
                    <Text style={styles.bankText}>Acc: {user.bankDetails.accountNumber}</Text>
                    <Text style={styles.bankText}>Name: {user.bankDetails.accountName}</Text>
                    <Text style={styles.bankText}>Branch: {user.bankDetails.branchCode}</Text>
                  </View>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Actions */}
        <View style={styles.actionsCard}>
          <Text style={styles.sectionTitle}>Actions</Text>

          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.info + '20' }]}
            onPress={() => navigation.navigate('EditUser', { userId })}
          >
            <MaterialIcons name="edit" size={24} color={colors.info} />
            <Text style={[styles.actionText, { color: colors.info }]}>Edit User</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: user.verified ? colors.warning + '20' : colors.success + '20' }]}
            onPress={handleToggleVerification}
            disabled={updating}
          >
            <MaterialIcons
              name={user.verified ? 'cancel' : 'verified'}
              size={24}
              color={user.verified ? colors.warning : colors.success}
            />
            <Text style={[styles.actionText, { color: user.verified ? colors.warning : colors.success }]}>
              {user.verified ? 'Unverify User' : 'Verify User'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.danger + '20' }]}
            onPress={handleDeleteUser}
          >
            <MaterialIcons name="delete" size={24} color={colors.danger} />
            <Text style={[styles.actionText, { color: colors.danger }]}>Delete User</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Preview Modal */}
      <Modal
        visible={!!previewDoc}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setPreviewDoc(null)}
        >
          <View style={styles.previewContainer}>
            <TouchableOpacity 
              style={styles.closePreview} 
              onPress={() => setPreviewDoc(null)}
            >
              <MaterialIcons name="close" size={32} color={colors.white} />
            </TouchableOpacity>
            {previewDoc && (
              <Image 
                source={{ uri: previewDoc }} 
                style={styles.fullImage} 
                resizeMode="contain" 
              />
            )}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: colors.gray,
  },
  errorText: {
    marginTop: 16,
    fontSize: 18,
    color: colors.danger,
    fontWeight: '600',
  },
  backButton: {
    marginTop: 24,
  },
  scrollContent: {
    padding: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  userName: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 8,
  },
  roleBadge: {
    backgroundColor: colors.primary + '20',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 8,
  },
  roleText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.success + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  verifiedText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.success,
  },
  unverifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.warning + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  unverifiedText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.warning,
  },
  detailsCard: {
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
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  detailContent: {
    flex: 1,
    marginLeft: 12,
  },
  detailLabel: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 16,
    color: colors.dark,
    fontWeight: '500',
  },
  sectionSubTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.dark,
    marginTop: 20,
    marginBottom: 12,
  },
  verificationSection: {
    marginTop: 10,
  },
  docsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  docItem: {
    width: 100,
    height: 120,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  docImage: {
    width: '100%',
    height: 80,
  },
  docLabel: {
    fontSize: 10,
    color: colors.gray,
    marginTop: 8,
    fontWeight: '600',
  },
  bankInfo: {
    marginTop: 10,
  },
  bankCard: {
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bankText: {
    fontSize: 14,
    color: colors.dark,
    marginBottom: 4,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '100%',
    height: '80%',
  },
  closePreview: {
    position: 'absolute',
    top: 40,
    right: 20,
    zIndex: 1,
  },
  actionsCard: {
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
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  actionText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 12,
  },
});

export default UserDetailsScreen;
