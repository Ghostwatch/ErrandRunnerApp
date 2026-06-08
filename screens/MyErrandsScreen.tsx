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
import { ref, onValue, off, update, push } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Errand, User } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';

const MyErrandsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [myErrands, setMyErrands] = useState<Errand[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'pending' | 'active' | 'completed' | 'cancelled'>('all');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      loadUserData(uid);
    }
    return () => {
      const usersRef = ref(database, `users/${auth.currentUser?.uid}`);
      off(usersRef);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadMyErrands();
    }
  }, [currentUser, selectedStatus]);

  const loadUserData = async (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setCurrentUser(snapshot.val());
      }
    });
  };

  const loadMyErrands = () => {
    if (!currentUser) return;

    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      try {
        const errands = snapshot.val() || {};
        const errandsArray = Object.entries(errands)
          .map(([id, errandData]) => ({
            ...(errandData as Errand),
            id,
          }))
          .filter(errand => {
            const ownerId = errand.ownerId || errand.clientId;
            if (currentUser.role === 'client') {
              return ownerId === auth.currentUser?.uid;
            } else if (currentUser.role === 'runner') {
              return errand.runnerId === auth.currentUser?.uid || errand.status === 'pending';
            }
            return false;
          })
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

        setMyErrands(errandsArray);
      } catch (error) {
        console.error('Error loading my errands:', error);
      }
    });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadMyErrands();
      setRefreshing(false);
    }, 1000);
  };

  const handleUpdateStatus = async (errandId: string, newStatus: Errand['status']) => {
    Alert.alert(
      'Update Errand Status',
      `Are you sure you want to change the status to ${newStatus}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Update',
          onPress: async () => {
            try {
              const updateData: Partial<Errand> = { status: newStatus };
              if (newStatus === 'completed') {
                updateData.completedAt = new Date().toISOString();
              }
              await update(ref(database, `errands/${errandId}`), updateData);
              Alert.alert('Success', 'Errand status updated successfully');
            } catch (error) {
              Alert.alert('Error', 'Failed to update errand status');
            }
          },
        },
      ]
    );
  };

  const handleApproveErrand = async (errand: Errand) => {
    Alert.alert(
      'Approve Runner',
      `${errand.runnerName} wants to run your errand for N${errand.amount}. Do you approve?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            try {
              // Update errand status back to pending
              await update(ref(database, `errands/${errand.id}`), {
                status: 'pending',
                runnerId: null,
                runnerName: null,
                runnerPhone: null,
                runnerLocation: null,
                acceptedAt: null,
              });

              // Send notification to runner
              if (errand.runnerId) {
                await push(ref(database, 'notifications'), {
                  title: 'Errand Offer Rejected',
                  message: `Your offer to run "${errand.title}" has been rejected by the owner.`,
                  type: 'errand_rejected',
                  errandId: errand.id,
                  errandTitle: errand.title,
                  runnerId: errand.runnerId,
                  ownerId: errand.ownerId || errand.clientId,
                  createdAt: new Date().toISOString(),
                  read: false,
                  audience: 'runner',
                });
              }

              Alert.alert('Rejected', 'The runner has been notified that their offer was rejected.');
            } catch (error) {
              console.error('Reject error:', error);
              Alert.alert('Error', 'Failed to reject errand offer');
            }
          },
        },
        {
          text: 'Approve',
          style: 'default',
          onPress: async () => {
            try {
              // Update errand status to awaiting_payment
              await update(ref(database, `errands/${errand.id}`), {
                status: 'awaiting_payment',
                acceptedAt: new Date().toISOString(),
              });

              // Send notification to runner
              if (errand.runnerId) {
                await push(ref(database, 'notifications'), {
                  title: 'Offer Accepted - Awaiting Payment',
                  message: `Your offer for "${errand.title}" was accepted! The client is now making the payment.`,
                  type: 'errand_accepted_awaiting_payment',
                  errandId: errand.id,
                  errandTitle: errand.title,
                  runnerId: errand.runnerId,
                  ownerId: errand.ownerId || errand.clientId,
                  createdAt: new Date().toISOString(),
                  read: false,
                  audience: 'runner',
                });
              }

              Alert.alert('Approved', 'Offer approved. Please proceed to pay to the app bank account.');
            } catch (error) {
              console.error('Approve error:', error);
              Alert.alert('Error', 'Failed to approve errand offer');
            }
          },
        },
      ]
    );
  };

  const renderStatusFilter = (status: typeof selectedStatus) => {
    const statusColors = {
      all: colors.gray,
      pending: colors.warning,
      active: colors.primary,
      completed: colors.success,
      cancelled: colors.danger,
    };

    return (
      <TouchableOpacity
        key={status}
        style={[
          styles.filterButton,
          selectedStatus === status && { backgroundColor: statusColors[status] },
        ]}
        onPress={() => setSelectedStatus(status)}
      >
        <Text style={[
          styles.filterButtonText,
          selectedStatus === status && styles.filterButtonTextActive,
        ]}>
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderErrandCard = (errand: Errand) => {
    const statusColors = {
      pending: colors.warning,
      pending_acceptance: colors.info,
      awaiting_payment: colors.warning,
      active: colors.primary,
      completed: colors.success,
      cancelled: colors.danger,
    };

    const statusInfo = {
      pending: { text: 'Pending', iconName: 'schedule' },
      pending_acceptance: { text: 'Pending Acceptance', iconName: 'pending' },
      awaiting_payment: { text: 'Awaiting Payment', iconName: 'payments' },
      active: { text: 'Active', iconName: 'directions-run' },
      completed: { text: 'Completed', iconName: 'check-circle' },
      cancelled: { text: 'Cancelled', iconName: 'cancel' },
    };

    return (
      <View key={errand.id} style={styles.errandCard}>
        <View style={styles.errandHeader}>
          <Text style={styles.errandTitle}>{errand.title}</Text>
          <View style={[styles.statusBadge, { backgroundColor: statusColors[errand.status] + '20' }]}>
            <View style={styles.statusContent}>
              <MaterialIcons 
                name={statusInfo[errand.status]?.iconName || 'help'} 
                size={14} 
                color={statusColors[errand.status]} 
              />
              <Text style={[styles.statusText, { color: statusColors[errand.status] }]}>
                {statusInfo[errand.status]?.text || 'Unknown'}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.errandDescription}>{errand.description}</Text>

        <View style={styles.errandDetails}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Category:</Text>
            <Text style={styles.detailValue}>{errand.category}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Budget:</Text>
            <Text style={[styles.detailValue, styles.budget]}>${errand.amount}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Location:</Text>
            <Text style={styles.detailValue}>{errand.location}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Deadline:</Text>
            <Text style={styles.detailValue}>
              {new Date(errand.deadline).toLocaleDateString()}
            </Text>
          </View>
          {currentUser?.role === 'client' && errand.runnerName && (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Runner:</Text>
              <Text style={styles.detailValue}>{errand.runnerName}</Text>
            </View>
          )}
          {currentUser?.role === 'runner' && (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Client:</Text>
              <Text style={styles.detailValue}>{errand.clientName}</Text>
            </View>
          )}
        </View>

        <View style={styles.errandActions}>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.info + '20' }]}
            onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
          >
            <Text style={[styles.actionButtonText, { color: colors.info }]}>View</Text>
          </TouchableOpacity>

          {errand.status === 'pending_acceptance' && currentUser?.role === 'client' && (
            <>
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: colors.success + '20' }]}
                onPress={() => handleApproveErrand(errand)}
              >
                <Text style={[styles.actionButtonText, { color: colors.success }]}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: colors.danger + '20' }]}
                onPress={() => handleApproveErrand(errand)}
              >
                <Text style={[styles.actionButtonText, { color: colors.danger }]}>Reject</Text>
              </TouchableOpacity>
            </>
          )}

          {errand.status === 'pending' && currentUser?.role === 'runner' && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.success + '20' }]}
              onPress={() => handleUpdateStatus(errand.id, 'active')}
            >
              <Text style={[styles.actionButtonText, { color: colors.success }]}>Start</Text>
            </TouchableOpacity>
          )}

          {errand.status === 'active' && currentUser?.role === 'runner' && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.success + '20' }]}
              onPress={() => handleUpdateStatus(errand.id, 'completed')}
            >
              <Text style={[styles.actionButtonText, { color: colors.success }]}>Complete</Text>
            </TouchableOpacity>
          )}

          {currentUser?.role === 'client' && errand.status === 'active' && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.warning + '20' }]}
              onPress={() => handleUpdateStatus(errand.id, 'cancelled')}
            >
              <Text style={[styles.actionButtonText, { color: colors.warning }]}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const filteredErrands = selectedStatus === 'all' 
    ? myErrands 
    : myErrands.filter(errand => errand.status === selectedStatus);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Errands</Text>
        <Text style={styles.subtitle}>
          {filteredErrands.length} errands found
        </Text>
      </View>

      {/* Filters */}
      <View style={styles.filtersContainer}>
        <Text style={styles.filtersTitle}>Filter by Status</Text>
        <View style={styles.filters}>
          {(['all', 'pending', 'active', 'completed', 'cancelled'] as const).map(renderStatusFilter)}
        </View>
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {filteredErrands.length > 0 ? (
          filteredErrands.map(renderErrandCard)
        ) : (
          <View style={styles.emptyState}>
            <MaterialIcons name="assignment" size={60} color={colors.gray} />
            <Text style={styles.emptyStateTitle}>No Errands Found</Text>
            <Text style={styles.emptyStateText}>
              {selectedStatus !== 'all'
                ? `No ${selectedStatus} errands found`
                : 'You haven\'t created or accepted any errands yet'}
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
  errandCard: {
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
  errandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  errandTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    flex: 1,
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
  errandDescription: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 16,
    lineHeight: 20,
  },
  errandDetails: {
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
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
  budget: {
    color: colors.success,
    fontWeight: '600',
  },
  errandActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 60,
    alignItems: 'center',
  },
  actionButtonText: {
    fontSize: 12,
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

export default MyErrandsScreen;
