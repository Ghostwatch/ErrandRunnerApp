import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, off, update, push, get } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Errand } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';
import { getCurrentLocation } from '../utils/permissions';
import { calculatePricing } from '../utils/maps';

interface PaymentModalData {
  visible: boolean;
  errand: Errand | null;
  paymentMethod: 'cash' | 'wallet' | 'bank';
  pricing?: any;
}

interface ErrandWithOwner extends Errand {
  ownerInfo?: {
    fullName: string;
    phoneNumber: string;
    address: string;
    email: string;
  };
}

const AvailableErrandsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [availableErrands, setAvailableErrands] = useState<ErrandWithOwner[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [paymentModal, setPaymentModal] = useState<PaymentModalData>({
    visible: false,
    errand: null,
    paymentMethod: 'cash',
  });
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setCurrentUser(user);
        loadUserData(user.uid);
      }
    });

    loadAvailableErrands();
    return () => {
      unsubscribe();
      const errandsRef = ref(database, 'errands');
      off(errandsRef);
    };
  }, []);

  const loadUserData = (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        setCurrentUser({ uid, ...snapshot.val() });
      }
    });
  };

  const loadAvailableErrands = () => {
    setIsFetching(true);
    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, async (snapshot) => {
      try {
        const errands = snapshot.val() || {};
        const errandsArray = Object.entries(errands)
          .map(([id, errandData]) => ({
            ...(errandData as Errand),
            id,
          }))
          .filter(errand => errand.status === 'pending')
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

        // Fetch owner information for each errand
        const errandsWithOwner = await Promise.all(
          errandsArray.map(async (errand) => {
            const ownerId = errand.ownerId || (errand as any).clientId;
            if (ownerId) {
              try {
                const ownerRef = ref(database, `users/${ownerId}`);
                const ownerSnapshot = await get(ownerRef);
                if (ownerSnapshot.exists()) {
                  return {
                    ...errand,
                    ownerInfo: ownerSnapshot.val(),
                  };
                }
              } catch (err) {
                console.error(`Error fetching owner ${ownerId}:`, err);
              }
            }
            return errand;
          })
        );

        setAvailableErrands(errandsWithOwner as ErrandWithOwner[]);
      } catch (error) {
        console.error('Error loading available errands:', error);
      } finally {
        setIsFetching(false);
      }
    });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadAvailableErrands();
      setRefreshing(false);
    }, 1000);
  };

  const handleAcceptErrand = async (errand: Errand) => {
    // Check if user is verified
    if (!currentUser || currentUser.status !== 'verified') {
      Alert.alert(
        'Verification Required',
        'You need to be verified before you can accept errands. Please contact the admin for verification.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Get Verified',
            onPress: () => navigation.navigate('VerificationRequired'),
          },
        ]
      );
      return;
    }

    setLoading(true);
    try {
      const pricing = await calculatePricing(errand.distance || 0);
      setPaymentModal({
        visible: true,
        errand,
        paymentMethod: 'wallet',
        pricing,
      });
    } catch (error) {
      Alert.alert('Error', 'Failed to calculate pricing');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAccept = async () => {
    if (!paymentModal.errand || !currentUser) return;

    setLoading(true);
    try {
      const errand = paymentModal.errand;
      const ownerId = errand.ownerId || (errand as any).clientId;

      const costs = paymentModal.pricing;

      // Get current location with error handling
      let location;
      try {
        location = await getCurrentLocation();
      } catch (locationError) {
        console.error('Location error:', locationError);
        // Continue without location if it fails
        location = { latitude: 0, longitude: 0 };
      }

      const errandUpdateData: any = {
        status: 'pending_acceptance',
        runnerId: currentUser.uid,
        runnerName: currentUser.fullName,
        paymentMethod: paymentModal.paymentMethod,
        costs: costs,
        offeredAt: new Date().toISOString(),
      };

      // Add location only if available
      if (location && location.latitude !== 0) {
        errandUpdateData.runnerLocation = location;
      }

      // Add phone if available
      if (currentUser.phone) {
        errandUpdateData.runnerPhone = currentUser.phone;
      } else if (currentUser.phoneNumber) {
        errandUpdateData.runnerPhone = currentUser.phoneNumber;
      }

      // Update errand
      await update(ref(database, `errands/${paymentModal.errand.id}`), errandUpdateData);

      // Send notification to errand owner (global notifications path)
      await push(ref(database, 'notifications'), {
        title: 'New Errand Offer',
        message: `${currentUser.fullName} wants to run your errand: "${paymentModal.errand.title}"`,
        type: 'errand_offer',
        errandId: paymentModal.errand.id,
        errandTitle: paymentModal.errand.title,
        runnerName: currentUser.fullName,
        runnerId: currentUser.uid,
        runnerPhone: errandUpdateData.runnerPhone || 'Not provided',
        ownerId: paymentModal.errand.ownerId || paymentModal.errand.clientId,
        paymentMethod: paymentModal.paymentMethod,
        totalCost: costs.total,
        timestamp: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        read: false,
        audience: 'owner',
      });

      setPaymentModal({ visible: false, errand: null, paymentMethod: 'cash' });
      Alert.alert('Success', 'Offer sent to errand owner. Waiting for approval.');
    } catch (error: any) {
      console.error('Errand acceptance error:', error);
      Alert.alert('Error', `Failed to accept errand: ${error.message || 'Please try again'}`);
    } finally {
      setLoading(false);
    }
  };

  const renderErrandCard = (errand: ErrandWithOwner) => {
    const categoryIcons: Record<string, keyof typeof MaterialIcons.glyphMap> = {
      grocery: 'shopping-cart',
      delivery: 'local-shipping',
      cleaning: 'cleaning-services',
      pet: 'pets',
      other: 'assignment',
    };

    return (
      <View key={errand.id} style={styles.errandCard}>
        <View style={styles.errandHeader}>
          <Text style={styles.errandTitle}>{errand.title}</Text>
          <View style={styles.errandMeta}>
            <View style={styles.errandCategory}>
              <MaterialIcons
                name={categoryIcons[errand.category] || 'assignment'}
                size={16}
                color={colors.gray}
              />
              <Text style={styles.categoryText}>{errand.category}</Text>
            </View>
            <Text style={styles.errandBudget}>${errand.amount}</Text>
          </View>
        </View>

        <Text style={styles.errandDescription}>{errand.description}</Text>

        {/* Owner Information Section */}
        {errand.ownerInfo && (
          <View style={styles.ownerSection}>
            <View style={styles.ownerHeader}>
              <MaterialIcons name="person" size={20} color={colors.primary} />
              <Text style={styles.ownerTitle}>Owner Information</Text>
            </View>
            <View style={styles.ownerDetails}>
              <View style={styles.ownerDetailRow}>
                <Text style={styles.ownerLabel}>Name:</Text>
                <Text style={styles.ownerValue}>{errand.ownerInfo.fullName}</Text>
              </View>
              <View style={styles.ownerDetailRow}>
                <Text style={styles.ownerLabel}>Phone:</Text>
                <Text style={styles.ownerValue}>{errand.ownerInfo.phoneNumber || 'Not provided'}</Text>
              </View>
              <View style={styles.ownerDetailRow}>
                <Text style={styles.ownerLabel}>Address:</Text>
                <Text style={styles.ownerValue}>{errand.ownerInfo.address || 'Not provided'}</Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.errandDetails}>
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
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Posted:</Text>
            <Text style={styles.detailValue}>
              {new Date(errand.createdAt).toLocaleDateString()}
            </Text>
          </View>
        </View>

        <View style={styles.errandActions}>
          <Button
            title="Accept Errand"
            onPress={() => handleAcceptErrand(errand)}
            variant="success"
            style={styles.acceptButton}
          />
          <Button
            title="View Details"
            onPress={() => navigation.navigate('ErrandDetails', { errandId: errand.id })}
            variant="outline"
            style={styles.detailsButton}
          />
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Available Errands</Text>
        <View style={{ width: 24 }} />
      </View>

      {isFetching ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Finding available errands...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          showsVerticalScrollIndicator={false}
        >
          {availableErrands.length > 0 ? (
            availableErrands.map(renderErrandCard)
          ) : (
            <View style={styles.emptyState}>
              <MaterialIcons name="assignment" size={60} color={colors.gray} />
              <Text style={styles.emptyStateTitle}>No Available Errands</Text>
              <Text style={styles.emptyStateText}>
                Check back later for new errands to accept
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* Payment Method Modal */}
      <Modal
        visible={paymentModal.visible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setPaymentModal({ visible: false, errand: null, paymentMethod: 'cash' })}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Accept Errand</Text>
              <TouchableOpacity onPress={() => setPaymentModal({ visible: false, errand: null, paymentMethod: 'cash' })}>
                <MaterialIcons name="close" size={24} color={colors.dark} />
              </TouchableOpacity>
            </View>

            {paymentModal.errand && paymentModal.pricing && (
              <>
                <Text style={styles.modalErrandTitle}>{paymentModal.errand.title}</Text>
                
                <View style={styles.costBreakdown}>
                  <Text style={styles.costTitle}>Cost Breakdown</Text>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>Errand Amount:</Text>
                    <Text style={styles.costValue}>N$ {paymentModal.pricing.errandCost.toFixed(2)}</Text>
                  </View>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>Taxi Fee (Round Trip):</Text>
                    <Text style={styles.costValue}>N$ {paymentModal.pricing.taxiFee.toFixed(2)}</Text>
                  </View>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>Runner Service Fee (7%):</Text>
                    <Text style={styles.costValue}>N$ {paymentModal.pricing.runnerServiceFee.toFixed(2)}</Text>
                  </View>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>System Service Fee (5%):</Text>
                    <Text style={styles.costValue}>N$ {paymentModal.pricing.systemServiceFee.toFixed(2)}</Text>
                  </View>
                  <View style={[styles.costRow, styles.totalRow]}>
                    <Text style={styles.totalLabel}>Total:</Text>
                    <Text style={styles.totalValue}>
                      N$ {paymentModal.pricing.total.toFixed(2)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.paymentTitle}>Payment Method</Text>
                <View style={styles.paymentMethods}>
                  {(['cash', 'wallet', 'bank'] as const).map((method) => (
                    <TouchableOpacity
                      key={method}
                      style={[
                        styles.paymentMethod,
                        paymentModal.paymentMethod === method && styles.paymentMethodSelected,
                      ]}
                      onPress={() => setPaymentModal({ ...paymentModal, paymentMethod: method })}
                    >
                      <MaterialIcons
                        name={
                          method === 'cash'
                            ? 'payments'
                            : method === 'wallet'
                            ? 'account-balance-wallet'
                            : 'account-balance'
                        }
                        size={24}
                        color={paymentModal.paymentMethod === method ? colors.white : colors.gray}
                      />
                      <Text
                        style={[
                          styles.paymentMethodText,
                          paymentModal.paymentMethod === method && styles.paymentMethodTextSelected,
                        ]}
                      >
                        {method === 'cash' ? 'Cash' : method === 'wallet' ? 'My Wallet' : 'Bank Transfer'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Button
                  title="Confirm Offer"
                  onPress={handleConfirmAccept}
                  loading={loading}
                  style={styles.confirmButton}
                />
              </>
            )}
          </View>
        </View>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  errandMeta: {
    alignItems: 'flex-end',
  },
  errandCategory: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  categoryText: {
    fontSize: 12,
    color: colors.gray,
  },
  errandBudget: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.success,
  },
  errandDescription: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 16,
    lineHeight: 20,
  },
  ownerSection: {
    backgroundColor: colors.primary + '10',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.primary + '20',
  },
  ownerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  ownerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
  ownerDetails: {
    gap: 8,
  },
  ownerDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ownerLabel: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '500',
  },
  ownerValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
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
  errandActions: {
    flexDirection: 'row',
    gap: 12,
  },
  acceptButton: {
    flex: 1,
  },
  detailsButton: {
    flex: 1,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyStateIcon: {
    fontSize: 60,
    marginBottom: 16,
  },
  emptyStateTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginTop: 16,
  },
  emptyStateText: {
    fontSize: 14,
    color: colors.gray,
    marginTop: 8,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
  },
  modalErrandTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
  },
  costBreakdown: {
    backgroundColor: `${colors.primary}10`,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  costTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 12,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  costLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  costValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.dark,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.dark,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  paymentTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 12,
  },
  paymentMethods: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  paymentMethod: {
    flex: 1,
    backgroundColor: colors.light,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  paymentMethodSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  paymentMethodText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.gray,
    marginTop: 8,
  },
  paymentMethodTextSelected: {
    color: colors.white,
  },
  confirmButton: {
    marginTop: 8,
  },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loaderText: {
    marginTop: 12,
    fontSize: 16,
    color: colors.gray,
  },
});

export default AvailableErrandsScreen;
