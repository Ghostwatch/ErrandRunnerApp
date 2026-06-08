import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Image,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off, update, remove, get, push } from 'firebase/database';
import { database, auth } from '../firebaseConfig';
import { Verification } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';

const VerificationsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [filteredVerifications, setFilteredVerifications] = useState<Verification[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = loadVerifications();
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    filterVerifications();
  }, [verifications, selectedFilter]);

  const loadVerifications = () => {
    const verificationsRef = ref(database, 'verifications');
    // Use onValue for real-time updates
    const unsubscribe = onValue(verificationsRef, (snapshot) => {
      const data = snapshot.val() || {};
      const verificationsArray = Object.entries(data).map(([id, verificationData]) => ({
        ...(verificationData as Verification),
        id,
      })).sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      
      setVerifications(verificationsArray);
      setLoading(false);
    });
    return unsubscribe;
  };

  const filterVerifications = () => {
    if (selectedFilter === 'all') {
      setFilteredVerifications(verifications);
    } else {
      setFilteredVerifications(verifications.filter(v => v.status === selectedFilter));
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    // With onValue, data is already real-time. Just simulate a delay for UX.
    setTimeout(() => {
      setRefreshing(false);
    }, 1000);
  };

  const handleApproveVerification = async (verification: Verification) => {
    Alert.alert(
      'Approve Verification',
      `Are you sure you want to approve ${verification.userName}'s verification?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              await update(ref(database, `verifications/${verification.id}`), {
                status: 'approved',
                reviewedAt: new Date().toISOString(),
                reviewedBy: auth.currentUser?.uid || 'admin',
              });

              // Also update user status to verified and clear verification flags
              await update(ref(database, `users/${verification.userId}`), {
                status: 'verified',
                verificationRequired: false,
                verificationDeadline: null,
                verificationPromptedAt: null,
                verificationSubmittedAt: new Date().toISOString(),
              });

              Alert.alert('Success', 'Verification approved successfully');
            } catch (error) {
              Alert.alert('Error', 'Failed to approve verification');
            }
          },
        },
      ]
    );
  };

  const handleRejectVerification = async (verification: Verification) => {
    Alert.alert(
      'Reject Verification',
      'Reason for rejection?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Invalid Documents', 
          onPress: () => processReject(verification, 'Invalid Documents') 
        },
        { 
          text: 'Incomplete Info', 
          onPress: () => processReject(verification, 'Incomplete Info') 
        },
        { 
          text: 'Other', 
          onPress: () => processReject(verification, 'Rejected by admin') 
        },
      ]
    );
  };

  const processReject = async (verification: Verification, reason: string) => {
    try {
      await update(ref(database, `verifications/${verification.id}`), {
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
        reviewedBy: auth.currentUser?.uid || 'admin',
        notes: reason,
      });

      // Update user status and flags to allow resubmission
      await update(ref(database, `users/${verification.userId}`), {
        status: 'pending',
        verificationRequired: true,
        verificationSubmittedAt: null,
      });

      // Optionally notify user
      await push(ref(database, `notifications/${verification.userId}`), {
        title: 'Verification Rejected',
        message: `Your identity verification was rejected. Reason: ${reason}. Please resubmit correct documents.`,
        type: 'error',
        createdAt: new Date().toISOString(),
        read: false,
      });

      Alert.alert('Success', 'Verification rejected successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to reject verification');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const renderFilterButton = (filter: typeof selectedFilter) => {
    const filterColors = {
      all: colors.gray,
      pending: colors.warning,
      approved: colors.success,
      rejected: colors.danger,
    };

    return (
      <TouchableOpacity
        key={filter}
        style={[
          styles.filterButton,
          selectedFilter === filter && { backgroundColor: filterColors[filter] },
        ]}
        onPress={() => setSelectedFilter(filter)}
      >
        <Text style={[
          styles.filterButtonText,
          selectedFilter === filter && styles.filterButtonTextActive,
        ]}>
          {filter.charAt(0).toUpperCase() + filter.slice(1)}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderVerificationCard = (verification: Verification) => {
    const statusColors = {
      pending: colors.warning,
      approved: colors.success,
      rejected: colors.danger,
    };

    const statusInfo: Record<string, { text: string; iconName: keyof typeof MaterialIcons.glyphMap }> = {
      pending: { text: 'Pending Review', iconName: 'pending' },
      approved: { text: 'Approved', iconName: 'check-circle' },
      rejected: { text: 'Rejected', iconName: 'cancel' },
    };

    return (
      <View key={verification.id} style={styles.verificationCard}>
        <View style={styles.verificationHeader}>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{verification.userName}</Text>
            <Text style={styles.userEmail}>{verification.userEmail}</Text>
            <View style={[styles.roleBadge, { backgroundColor: colors.primary + '20' }]}>
              <Text style={[styles.roleBadgeText, { color: colors.primary }]}>
                {verification.userRole.toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusColors[verification.status] + '20' }]}>
            <View style={styles.statusContent}>
              <MaterialIcons 
                name={statusInfo[verification.status]?.iconName || 'help'} 
                size={14} 
                color={statusColors[verification.status]} 
              />
              <Text style={[styles.statusText, { color: statusColors[verification.status] }]}>
                {statusInfo[verification.status]?.text || 'Unknown'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.verificationDetails}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Submitted:</Text>
            <Text style={styles.detailValue}>
              {new Date(verification.submittedAt).toLocaleDateString()}
            </Text>
          </View>
          
          <View style={styles.docsSection}>
            <Text style={styles.detailLabel}>Identity Documents:</Text>
            <View style={styles.docsGrid}>
              {verification.identityDocs.front && (
                <TouchableOpacity 
                  style={styles.docThumbnail}
                  onPress={() => setPreviewDoc(verification.identityDocs.front || null)}
                >
                  <Image source={{ uri: verification.identityDocs.front }} style={styles.thumbnailImage} />
                  <Text style={styles.docThumbnailText}>Front</Text>
                </TouchableOpacity>
              )}
              {verification.identityDocs.back && (
                <TouchableOpacity 
                  style={styles.docThumbnail}
                  onPress={() => setPreviewDoc(verification.identityDocs.back || null)}
                >
                  <Image source={{ uri: verification.identityDocs.back }} style={styles.thumbnailImage} />
                  <Text style={styles.docThumbnailText}>Back</Text>
                </TouchableOpacity>
              )}
              {verification.identityDocs.pdf && (
                <TouchableOpacity style={styles.docThumbnail}>
                  <MaterialIcons name="picture-as-pdf" size={32} color={colors.danger} />
                  <Text style={styles.docThumbnailText}>PDF</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {verification.residenceDoc && (
            <View style={styles.docsSection}>
              <Text style={styles.detailLabel}>Proof of Residence:</Text>
              <TouchableOpacity 
                style={[styles.docThumbnail, { width: '100%', height: 100 }]}
                onPress={() => setPreviewDoc(verification.residenceDoc || null)}
              >
                <Image source={{ uri: verification.residenceDoc }} style={styles.thumbnailImage} />
              </TouchableOpacity>
            </View>
          )}

          {verification.bankDetails && (
            <View style={styles.bankSection}>
              <Text style={styles.detailLabel}>Bank Details:</Text>
              <View style={styles.bankCard}>
                <Text style={styles.bankText}>{verification.bankDetails.bankName}</Text>
                <Text style={styles.bankText}>{verification.bankDetails.accountNumber}</Text>
                <Text style={styles.bankText}>{verification.bankDetails.accountName}</Text>
              </View>
            </View>
          )}

          {verification.notes && (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Notes:</Text>
              <Text style={styles.detailValue}>{verification.notes}</Text>
            </View>
          )}
          {verification.reviewedAt && (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Reviewed:</Text>
              <Text style={styles.detailValue}>
                {new Date(verification.reviewedAt).toLocaleDateString()}
              </Text>
            </View>
          )}
        </View>

        {verification.status === 'pending' && (
          <View style={styles.verificationActions}>
            <Button
              title="Approve"
              onPress={() => handleApproveVerification(verification)}
              variant="success"
              style={styles.actionButton}
            />
            <Button
              title="Reject"
              onPress={() => handleRejectVerification(verification)}
              variant="danger"
              style={styles.actionButton}
            />
          </View>
        )}
      </View>
    );
  };

  const pendingCount = verifications.filter(v => v.status === 'pending').length;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>User Verifications</Text>
        <Text style={styles.subtitle}>
          {pendingCount > 0 ? `${pendingCount} pending verifications` : 'All verifications processed'}
        </Text>
      </View>

      {/* Filters */}
      <View style={styles.filtersContainer}>
        <Text style={styles.filtersTitle}>Filter by Status</Text>
        <View style={styles.filters}>
          {(['all', 'pending', 'approved', 'rejected'] as const).map(renderFilterButton)}
        </View>
      </View>

      {/* Verifications List */}
      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {filteredVerifications.length > 0 ? (
          filteredVerifications.map(renderVerificationCard)
        ) : (
          <View style={styles.emptyState}>
            <MaterialIcons name="assignment" size={60} color={colors.gray} />
            <Text style={styles.emptyStateTitle}>No verifications found</Text>
            <Text style={styles.emptyStateText}>
              {selectedFilter !== 'all'
                ? `No ${selectedFilter} verifications found`
                : 'No verifications have been submitted yet'}
            </Text>
          </View>
        )}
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
  filtersContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filtersTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.border,
  },
  filterButtonText: {
    fontSize: 12,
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
  verificationCard: {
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
  verificationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  userInfo: {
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
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  verificationDetails: {
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  detailLabel: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14,
    color: colors.dark,
    flex: 1,
    textAlign: 'right',
  },
  verificationActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
  docsSection: {
    marginTop: 12,
    marginBottom: 8,
  },
  docsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  docThumbnail: {
    width: 80,
    height: 80,
    backgroundColor: colors.background,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  docThumbnailText: {
    fontSize: 10,
    color: colors.gray,
    marginTop: 4,
    position: 'absolute',
    bottom: 2,
    backgroundColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  bankSection: {
    marginTop: 12,
    marginBottom: 8,
  },
  bankCard: {
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  bankText: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '500',
    marginBottom: 2,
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
});

export default VerificationsScreen;
