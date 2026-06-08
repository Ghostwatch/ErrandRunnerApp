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
import { ref, onValue, off, update, remove } from 'firebase/database';
import { database } from '../firebaseConfig';
import { Errand, User } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';

const ErrandsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [errands, setErrands] = useState<Errand[]>([]);
  const [filteredErrands, setFilteredErrands] = useState<Errand[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'pending' | 'active' | 'completed' | 'cancelled'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    active: 0,
    completed: 0,
  });

  useEffect(() => {
    loadErrands();
    return () => {
      const errandsRef = ref(database, 'errands');
      off(errandsRef);
    };
  }, []);

  useEffect(() => {
    filterErrands();
  }, [errands, selectedStatus]);

  const loadErrands = () => {
    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      try {
        const data = snapshot.val() || {};
        const errandsArray = Object.entries(data).map(([id, errandData]) => ({
          ...(errandData as Errand),
          id,
        })).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        
        setErrands(errandsArray);
        
        // Update stats
        const newStats = {
          total: errandsArray.length,
          pending: errandsArray.filter(e => e.status === 'pending').length,
          active: errandsArray.filter(e => e.status === 'active').length,
          completed: errandsArray.filter(e => e.status === 'completed').length,
        };
        setStats(newStats);
      } catch (error) {
        console.error('Error loading errands:', error);
      }
    });
  };

  const filterErrands = () => {
    if (selectedStatus === 'all') {
      setFilteredErrands(errands);
    } else {
      setFilteredErrands(errands.filter(errand => errand.status === selectedStatus));
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadErrands();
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

  const handleDeleteErrand = (errand: Errand) => {
    Alert.alert(
      'Delete Errand',
      `Are you sure you want to delete "${errand.title}"? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await remove(ref(database, `errands/${errand.id}`));
              Alert.alert('Success', 'Errand deleted successfully');
            } catch (error) {
              Alert.alert('Error', 'Failed to delete errand');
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
      active: colors.primary,
      completed: colors.success,
      cancelled: colors.danger,
    };

    const statusInfo: Record<string, { text: string; iconName: keyof typeof MaterialIcons.glyphMap }> = {
      pending: { text: 'Pending', iconName: 'pending' },
      active: { text: 'Active', iconName: 'directions-run' },
      completed: { text: 'Completed', iconName: 'check-circle' },
      cancelled: { text: 'Cancelled', iconName: 'cancel' },
    };

    return (
      <View key={errand.id} style={styles.errandCard}>
        <View style={styles.errandHeader}>
          <View style={styles.errandTitleRow}>
            <Text style={styles.errandId}>{errand.id}</Text>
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
          <Text style={styles.errandTitle}>{errand.title}</Text>
        </View>

        <View style={styles.errandDetails}>
          <Text style={styles.errandDescription}>{errand.description}</Text>
          
          <View style={styles.errandInfo}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Client:</Text>
              <Text style={styles.infoValue}>{errand.clientName}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Runner:</Text>
              <Text style={styles.infoValue}>
                {errand.runnerName || 'Not assigned'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Amount:</Text>
              <Text style={[styles.infoValue, styles.amount]}>${errand.amount.toFixed(2)}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Created:</Text>
              <Text style={styles.infoValue}>
                {new Date(errand.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.errandActions}>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.info + '20' }]}
            onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
          >
            <Text style={[styles.actionButtonText, { color: colors.info }]}>View</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.warning + '20' }]}
            onPress={() => navigation.navigate('EditErrand', { errandId: errand.id })}
          >
            <Text style={[styles.actionButtonText, { color: colors.warning }]}>Edit</Text>
          </TouchableOpacity>

          {errand.status === 'pending' && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.primary + '20' }]}
              onPress={() => handleUpdateStatus(errand.id, 'active')}
            >
              <Text style={[styles.actionButtonText, { color: colors.primary }]}>Activate</Text>
            </TouchableOpacity>
          )}

          {errand.status === 'active' && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.success + '20' }]}
              onPress={() => handleUpdateStatus(errand.id, 'completed')}
            >
              <Text style={[styles.actionButtonText, { color: colors.success }]}>Complete</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.danger + '20' }]}
            onPress={() => handleDeleteErrand(errand)}
          >
            <Text style={[styles.actionButtonText, { color: colors.danger }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Errand Management</Text>
        <Text style={styles.subtitle}>Manage all platform errands</Text>
      </View>

      {/* Stats Cards */}
      <View style={styles.statsContainer}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.pending}</Text>
          <Text style={styles.statLabel}>Pending</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.active}</Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.completed}</Text>
          <Text style={styles.statLabel}>Completed</Text>
        </View>
      </View>

      {/* Filters */}
      <View style={styles.filtersContainer}>
        <Text style={styles.filtersTitle}>Filter by Status</Text>
        <View style={styles.filters}>
          {(['all', 'pending', 'active', 'completed', 'cancelled'] as const).map(renderStatusFilter)}
        </View>
      </View>

      {/* Errands List */}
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
            <Text style={styles.emptyStateTitle}>No errands found</Text>
            <Text style={styles.emptyStateText}>
              {selectedStatus !== 'all'
                ? `No ${selectedStatus} errands found`
                : 'No errands have been created yet'}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('PostErrand')}
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>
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
  statsContainer: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 8,
    padding: 12,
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
    marginTop: 2,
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
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  errandHeader: {
    marginBottom: 12,
  },
  errandTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  errandId: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.gray,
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
  errandTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
  },
  errandDetails: {
    marginBottom: 16,
  },
  errandDescription: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 12,
    lineHeight: 20,
  },
  errandInfo: {
    gap: 4,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 12,
    color: colors.gray,
  },
  infoValue: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.dark,
  },
  amount: {
    color: colors.success,
    fontWeight: '600',
  },
  errandActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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

export default ErrandsScreen;
