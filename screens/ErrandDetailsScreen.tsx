import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off, update, push, runTransaction, get, set } from 'firebase/database';
import { onAuthStateChanged } from 'firebase/auth';
import { database, auth } from '../firebaseConfig';
import { Errand, User, PricingConfig } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';
import { getCurrentLocation } from '../utils/permissions';
import Map from '../components/Map';
import { getRouteInfo, calculatePricing, getPricingConfig } from '../utils/maps';
import * as Location from 'expo-location';

const ErrandDetailsScreen: React.FC<any> = ({ route, navigation }) => {
  const { errandId } = route?.params || {};
  const [errand, setErrand] = useState<Errand | null>(null);
  const [ownerInfo, setOwnerInfo] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'cash' | 'mobile' | 'bank' | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [runnerInfo, setRunnerInfo] = useState<User | null>(null);
  const [runnerLiveLocation, setRunnerLiveLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [routeCoordinates, setRouteCoordinates] = useState<any[]>([]);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig | null>(null);
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);

  useEffect(() => {
    if (errandId) {
      loadErrandDetails();
      loadCurrentUser();
      getUserLocation();
      fetchConfig();
    } else {
      setLoading(false);
    }
    return () => {
      if (errandId) {
        const errandRef = ref(database, `errands/${errandId}`);
        off(errandRef);
        // Clean up runner tracking if active
        if (errand?.runnerId) {
          const runnerLocRef = ref(database, `activeJobs/${errandId}/runnerLocation`);
          off(runnerLocRef);
        }
      }
    };
  }, [errandId]);

  useEffect(() => {
    if (errand?.status === 'active' && errand?.runnerId) {
      if (errand.runnerId === currentUser?.uid) {
        // Current user is the runner, start updating location
        let locationSubscription: any = null;

        (async () => {
          let { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== 'granted') return;

          locationSubscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.High,
              distanceInterval: 10,
            },
            (location) => {
              const runnerLocRef = ref(database, `activeJobs/${errandId}/runnerLocation`);
              set(runnerLocRef, {
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                timestamp: location.timestamp,
              });
            }
          );
        })();

        return () => {
          if (locationSubscription) {
            locationSubscription.remove();
          }
        };
      } else {
        // Current user is the client, listen to runner location
        const runnerLocRef = ref(database, `activeJobs/${errandId}/runnerLocation`);
        const unsubscribe = onValue(runnerLocRef, (snapshot) => {
          if (snapshot.exists()) {
            setRunnerLiveLocation(snapshot.val());
          }
        });
        return () => off(runnerLocRef);
      }
    }
  }, [errand?.status, errand?.runnerId, currentUser?.uid]);

  const loadCurrentUser = () => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        const userRef = ref(database, `users/${firebaseUser.uid}`);
        onValue(userRef, (snapshot) => {
          if (snapshot.exists()) {
            setCurrentUser({ uid: firebaseUser.uid, ...snapshot.val() });
          }
        });
      }
    });

    return unsubscribe;
  };

  const getUserLocation = async () => {
    const location = await getCurrentLocation();
    if (location) {
      setUserLocation(location);
    }
  };

  const loadErrandDetails = () => {
    const errandRef = ref(database, `errands/${errandId}`);
    onValue(errandRef, async (snapshot) => {
      const data = snapshot.val();
      if (data) {
        setErrand({ ...data, id: errandId });

        // Fetch owner information from database
        const ownerId = data.ownerId || data.clientId;
        if (ownerId) {
          const ownerRef = ref(database, `users/${ownerId}`);
          onValue(ownerRef, (ownerSnapshot) => {
            if (ownerSnapshot.exists()) {
              setOwnerInfo(ownerSnapshot.val());
            }
          }, { onlyOnce: true });
        }

        // Fetch runner information if available
        if (data.runnerId) {
          const runnerRef = ref(database, `users/${data.runnerId}`);
          onValue(runnerRef, (runnerSnapshot) => {
            if (runnerSnapshot.exists()) {
              setRunnerInfo({ uid: data.runnerId, ...runnerSnapshot.val() });
            }
          }, { onlyOnce: true });
        }

        // Fetch route info if pickup and delivery locations are available
        if (data.pickupLocation && data.deliveryLocation) {
          const route = await getRouteInfo(
            data.pickupLocation.latitude,
            data.pickupLocation.longitude,
            data.deliveryLocation.latitude,
            data.deliveryLocation.longitude
          );
          if (route && route.geometry) {
            // Convert [lng, lat] to {latitude, longitude}
            const coords = route.geometry.map((point: any) => ({
              latitude: point[1],
              longitude: point[0],
            }));
            setRouteCoordinates(coords);
          }
        }
      }
      setLoading(false);
    });
  };

  const handleStartChat = async (targetUser: User) => {
    if (!currentUser || !targetUser) return;
    
    const currentUid = currentUser.uid;
    const targetUid = targetUser.uid;
    const chatRef = ref(database, 'chats');
    const snapshot = await get(chatRef);
    const chats = snapshot.val() || {};
    
    let existingChatId = null;
    Object.entries(chats).forEach(([id, chat]: [string, any]) => {
      if (chat.participants.includes(currentUid) && chat.participants.includes(targetUid)) {
        existingChatId = id;
      }
    });

    if (existingChatId) {
      navigation.navigate('Chat', { chatId: existingChatId, otherUserName: targetUser.fullName });
    } else {
      const newChatRef = push(chatRef);
      const chatData = {
        participants: [currentUid, targetUid],
        participantNames: {
          [currentUid]: currentUser.fullName,
          [targetUid]: targetUser.fullName
        },
        participantAvatars: {
          [currentUid]: currentUser.avatar || '',
          [targetUid]: targetUser.avatar || ''
        },
        createdAt: new Date().toISOString()
      };
      await set(newChatRef, chatData);
      navigation.navigate('Chat', { chatId: newChatRef.key, otherUserName: targetUser.fullName });
    }
  };

  const handleLikeErrand = async () => {
    if (!errand || !currentUser || errand.status !== 'completed') return;

    const errandRef = ref(database, `errands/${errandId}`);
    const runnerId = errand.runnerId;

    try {
      await runTransaction(errandRef, (currentData) => {
        if (currentData) {
          if (!currentData.likes) {
            currentData.likes = [];
          }
          const index = currentData.likes.indexOf(currentUser.uid);
          if (index === -1) {
            currentData.likes.push(currentUser.uid);
          } else {
            currentData.likes.splice(index, 1);
          }
        }
        return currentData;
      });

      // Update runner's total likes count
      if (runnerId) {
        const runnerRef = ref(database, `users/${runnerId}`);
        await runTransaction(runnerRef, (currentData) => {
          if (currentData) {
            const likesCount = (currentData.likesCount || 0) + (errand.likes?.includes(currentUser.uid) ? -1 : 1);
            currentData.likesCount = Math.max(0, likesCount);
          }
          return currentData;
        });
      }
    } catch (error) {
      console.error('Error liking errand:', error);
      Alert.alert('Error', 'Failed to update like');
    }
  };

  const renderPricingInfo = () => {
    if (!errand?.costs) return null;
    const { costs } = errand;

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Cost Breakdown</Text>
        <View style={styles.pricingCard}>
          <View style={styles.pricingRow}>
            <Text style={styles.pricingLabel}>Errand Base + Dist</Text>
            <Text style={styles.pricingValue}>N$ {(costs.errandCost || 0).toFixed(2)}</Text>
          </View>
          <View style={styles.pricingRow}>
            <Text style={styles.pricingLabel}>Taxi Fee</Text>
            <Text style={styles.pricingValue}>N$ {(costs.taxiFee || 0).toFixed(2)}</Text>
          </View>
          <View style={styles.pricingRow}>
            <Text style={styles.pricingLabel}>Runner Service Fee</Text>
            <Text style={styles.pricingValue}>N$ {(costs.runnerServiceFee || 0).toFixed(2)}</Text>
          </View>
          <View style={styles.pricingRow}>
            <Text style={styles.pricingLabel}>System Fee</Text>
            <Text style={styles.pricingValue}>N$ {(costs.systemServiceFee || 0).toFixed(2)}</Text>
          </View>
          <View style={[styles.pricingRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total Amount</Text>
            <Text style={styles.totalValue}>N$ {(costs.total || 0).toFixed(2)}</Text>
          </View>
        </View>
        {errand.paymentMethod && (
          <View style={styles.paymentMethodInfo}>
            <MaterialIcons 
              name={errand.paymentMethod === 'wallet' ? 'account-balance-wallet' : errand.paymentMethod === 'bank' ? 'account-balance' : 'payments'} 
              size={20} 
              color={colors.gray} 
            />
            <Text style={styles.paymentMethodText}>
              Payment via {errand.paymentMethod.toUpperCase()}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const handleEditErrandAdmin = () => {
    navigation.navigate('PostErrand', { errandId, isEditing: true });
  };

  const handleDeleteErrandAdmin = async () => {
    Alert.alert(
      'Admin: Delete Errand',
      'Are you sure you want to permanently delete this errand?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await remove(ref(database, `errands/${errandId}`));
              Alert.alert('Deleted', 'Errand has been permanently removed.');
              navigation.goBack();
            } catch (error) {
              Alert.alert('Error', 'Failed to delete errand');
            }
          }
        }
      ]
    );
  };

  const fetchConfig = async () => {
    const config = await getPricingConfig();
    setPricingConfig(config);
  };

  const calculateTotalCost = () => {
    if (!errand || !pricingConfig) return { total: '0.00', serviceFee: '0.00' };
    
    // Use the same logic as calculatePricing
    const distanceKm = errand.distance || 0;
    const errandBaseCost = 20;
    const taxiFee = pricingConfig.baseTaxiFee;
    const distanceCost = distanceKm * pricingConfig.perKmRate;
    const totalErrandCost = errandBaseCost + distanceCost + taxiFee;
    
    const runnerServiceFee = totalErrandCost * (pricingConfig.runnerServiceFeePercent / 100);
    const systemServiceFee = totalErrandCost * (pricingConfig.systemServiceFeePercent / 100);
    const total = totalErrandCost + runnerServiceFee + systemServiceFee;

    return {
      total: total.toFixed(2),
      runnerServiceFee: runnerServiceFee.toFixed(2),
      systemServiceFee: systemServiceFee.toFixed(2),
      errandCost: totalErrandCost.toFixed(2),
      taxiFee: taxiFee.toFixed(2),
    };
  };

  const handleAcceptErrand = async () => {
    if (!errand || !currentUser) return;

    // Check if user is verified
    if (currentUser.status !== 'verified') {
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

    setShowPaymentModal(true);
  };

  const handleConfirmAccept = async () => {
    if (!errand || !currentUser || !selectedPaymentMethod) {
      Alert.alert('Error', 'Please select a payment method');
      return;
    }

    setAccepting(true);
    try {
      // Use existing costs or calculate if missing
      let costs = errand.costs;
      if (!costs) {
        const pricing = await calculatePricing(errand.distance || 0);
        costs = {
          errandCost: pricing.errandCost,
          taxiFee: pricing.taxiFee,
          runnerServiceFee: pricing.runnerServiceFee,
          systemServiceFee: pricing.systemServiceFee,
          total: pricing.total,
        };
      }

      // Update errand with runner info and payment details
      await update(ref(database, `errands/${errandId}`), {
        status: 'pending_acceptance',
        runnerId: currentUser.uid,
        runnerName: currentUser.fullName,
        runnerPhone: currentUser.phoneNumber,
        paymentMethod: selectedPaymentMethod,
        costs: costs,
        runnerLocation: userLocation,
        acceptedAt: new Date().toISOString(),
      });

      // Send notification to errand owner
      await push(ref(database, `notifications/${errand.clientId}`), {
        type: 'errand_offer',
        errandId: errandId,
        errandTitle: errand.title,
        runnerName: currentUser.fullName,
        runnerPhone: currentUser.phoneNumber,
        paymentMethod: selectedPaymentMethod,
        totalCost: costs.total,
        timestamp: new Date().toISOString(),
        read: false,
      });

      setShowPaymentModal(false);
      Alert.alert(
        'Offer Sent',
        'Your offer has been sent to the errand owner. Wait for their acceptance.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to send offer');
    } finally {
      setAccepting(false);
    }
  };

  const handleCompleteErrand = async () => {
    if (!errand) return;

    Alert.alert(
      'Complete Errand',
      'Are you sure you want to mark this errand as completed?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete',
          style: 'destructive',
          onPress: async () => {
            try {
              const location = await getCurrentLocation();
              
              // Get calculated costs from errand
              const costs = errand.costs || {
                total: errand.amount,
                errandCost: errand.amount * 0.88, // fallback
                runnerServiceFee: errand.amount * 0.07,
                systemServiceFee: errand.amount * 0.05,
              };

              const ownerId = errand.ownerId || errand.clientId;
              const ownerRef = ref(database, `users/${ownerId}`);
              const runnerRef = ref(database, `users/${errand.runnerId}`);
              const systemRef = ref(database, 'system/finance');
              
              const ownerSnap = await get(ownerRef);
              const runnerSnap = await get(runnerRef);
              const systemSnap = await get(systemRef);
              
              const updates: any = {};

              // 1. Deduct from client's pending balance
              if (ownerSnap.exists()) {
                const ownerData = ownerSnap.val();
                updates[`users/${ownerId}/walletPending`] = Math.max(0, (ownerData.walletPending || 0) - costs.total);
              }

              // 2. Add to runner's balance (Earnings = Errand Cost + Runner Service Fee)
              const runnerEarnings = (costs.errandCost || 0) + (costs.runnerServiceFee || 0);
              if (runnerSnap.exists()) {
                const runnerData = runnerSnap.val();
                updates[`users/${errand.runnerId}/walletBalance`] = (runnerData.walletBalance || 0) + runnerEarnings;
                updates[`users/${errand.runnerId}/completedCount`] = (runnerData.completedCount || 0) + 1;
              }

              // 3. Update System Revenue (paid to company account)
              const systemData = systemSnap.exists() ? systemSnap.val() : { totalRevenue: 0, totalRunnerPayouts: 0 };
              updates['system/finance/totalRevenue'] = (systemData.totalRevenue || 0) + costs.total;
              updates['system/finance/totalRunnerPayouts'] = (systemData.totalRunnerPayouts || 0) + runnerEarnings;
              updates['system/finance/netBalance'] = (systemData.netBalance || 0) + costs.systemServiceFee;

              // 4. Update Errand status
              updates[`errands/${errandId}`] = {
                ...errand,
                status: 'completed',
                completedAt: new Date().toISOString(),
                deliveryLocation: location,
                earnings: {
                  total: costs.total,
                  runnerEarnings: runnerEarnings,
                  systemFee: costs.systemServiceFee,
                }
              };

              // 5. Record transactions
              const transactionRef = push(ref(database, 'wallet_transactions'));
              updates[`wallet_transactions/${transactionRef.key}`] = {
                id: transactionRef.key,
                userId: errand.runnerId,
                amount: runnerEarnings,
                type: 'earning',
                status: 'completed',
                method: 'wallet',
                errandId: errandId,
                createdAt: new Date().toISOString(),
              };

              await update(ref(database), updates);

              // Send notification to client
              await push(ref(database, `notifications/${ownerId}`), {
                title: 'Errand Completed!',
                message: `"${errand.title}" has been completed. Check your delivery!`,
                type: 'errand_completed',
                errandId: errandId,
                createdAt: new Date().toISOString(),
                read: false,
                audience: 'owner',
              });

              Alert.alert(
                'Success',
                'Errand marked as completed',
                [{ text: 'OK', onPress: () => navigation.goBack() }]
              );
            } catch (error) {
              console.error('Complete errand error:', error);
              Alert.alert('Error', 'Failed to complete errand');
            }
          },
        },
      ]
    );
  };

  const handleCancelErrand = async () => {
    if (!errand) return;

    Alert.alert(
      'Cancel Errand',
      'Are you sure you want to cancel this errand?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes',
          style: 'destructive',
          onPress: async () => {
            try {
              await update(ref(database, `errands/${errandId}`), {
                status: 'cancelled',
                cancelledAt: new Date().toISOString(),
              });

              Alert.alert(
                'Success',
                'Errand cancelled',
                [{ text: 'OK', onPress: () => navigation.goBack() }]
              );
            } catch (error) {
              Alert.alert('Error', 'Failed to cancel errand');
            }
          },
        },
      ]
    );
  };

  const handleApproveErrand = async () => {
    if (!errand) return;

    Alert.alert(
      'Approve Runner',
      `${errand.runnerName} wants to run your errand for N$${(errand.amount || 0).toFixed(2)}. Do you approve?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              await update(ref(database, `errands/${errandId}`), {
                status: 'awaiting_payment',
                acceptedAt: new Date().toISOString(),
              });

              // Send notification to runner
              if (errand.runnerId) {
                await push(ref(database, `notifications/${errand.runnerId}`), {
                  title: 'Offer Accepted - Awaiting Payment',
                  message: `Your offer for "${errand.title}" was accepted! The client is now making the payment.`,
                  type: 'errand_accepted_awaiting_payment',
                  errandId: errandId,
                  errandTitle: errand.title,
                  runnerId: errand.runnerId,
                  ownerId: errand.ownerId || errand.clientId,
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }

              Alert.alert('Approved', 'Offer approved. Please proceed to pay to the app bank account to give the runner a green light.');
            } catch (error) {
              console.error('Approve error:', error);
              Alert.alert('Error', 'Failed to approve errand offer');
            }
          },
        },
      ]
    );
  };

  const handleConfirmPayment = async () => {
    if (!errand) return;

    Alert.alert(
      'Confirm Payment',
      'By clicking confirm, you agree that you have transferred the funds to the app bank account. The runner will be notified to start the errand.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Paid',
          onPress: async () => {
            try {
              const ownerId = errand.ownerId || errand.clientId;
              const ownerRef = ref(database, `users/${ownerId}`);
              const ownerSnap = await get(ownerRef);
              const ownerData = ownerSnap.val();

              const updates: any = {};
              updates[`errands/${errandId}/status`] = 'active';
              updates[`errands/${errandId}/paidAt`] = new Date().toISOString();
              
              // Add to client's pending wallet (money is now in app's possession)
              const totalAmount = errand.costs?.total || errand.amount;
              updates[`users/${ownerId}/walletPending`] = (ownerData?.walletPending || 0) + totalAmount;

              await update(ref(database), updates);

              // Send notification to runner
              if (errand.runnerId) {
                await push(ref(database, `notifications/${errand.runnerId}`), {
                  title: 'Go Run Errand! (Paid)',
                  message: `The client has confirmed payment for "${errand.title}". You have the green light to start!`,
                  type: 'errand_paid_green_light',
                  errandId: errandId,
                  errandTitle: errand.title,
                  runnerId: errand.runnerId,
                  ownerId: errand.ownerId || errand.clientId,
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }

              Alert.alert('Success', 'Payment confirmed. The runner has been notified.');
            } catch (error) {
              console.error('Confirm payment error:', error);
              Alert.alert('Error', 'Failed to confirm payment');
            }
          },
        },
      ]
    );
  };

  const handleRejectErrand = async () => {
    if (!errand) return;

    Alert.alert(
      'Reject Runner',
      'Are you sure you want to reject this runner? The errand will be available for other runners.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            try {
              await update(ref(database, `errands/${errandId}`), {
                status: 'pending',
                runnerId: null,
                runnerName: null,
                runnerPhone: null,
                runnerLocation: null,
                acceptedAt: null,
              });

              // Send notification to runner
              if (errand.runnerId) {
                await push(ref(database, `notifications/${errand.runnerId}`), {
                  title: 'Errand Offer Rejected',
                  message: `Your offer to run "${errand.title}" has been rejected by the owner.`,
                  type: 'errand_rejected',
                  errandId: errandId,
                  errandTitle: errand.title,
                  runnerId: errand.runnerId,
                  ownerId: errand.ownerId || errand.clientId,
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }

              Alert.alert('Rejected', 'The runner has been notified that their offer was rejected.');
            } catch (error) {
              console.error('Reject error:', error);
              Alert.alert('Error', 'Failed to reject errand offer');
            }
          },
        },
      ]
    );
  };

  const handleDeleteErrand = async () => {
    if (!errand) return;

    Alert.alert(
      'Delete Errand',
      'Are you sure you want to delete this errand? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await update(ref(database, `errands/${errandId}`), {
                status: 'cancelled',
                deletedAt: new Date().toISOString(),
              });

              Alert.alert(
                'Deleted',
                'Errand has been deleted',
                [{ text: 'OK', onPress: () => navigation.goBack() }]
              );
            } catch (error) {
              Alert.alert('Error', 'Failed to delete errand');
            }
          },
        },
      ]
    );
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending':
        return colors.warning;
      case 'active':
        return colors.primary;
      case 'completed':
        return colors.success;
      case 'cancelled':
        return colors.danger;
      default:
        return colors.gray;
    }
  };

  const getStatusIcon = (status: string): keyof typeof MaterialIcons.glyphMap => {
    switch (status) {
      case 'pending':
        return 'pending';
      case 'active':
        return 'directions-run';
      case 'completed':
        return 'check-circle';
      case 'cancelled':
        return 'cancel';
      default:
        return 'help';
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

  if (!errand) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <MaterialIcons name="error" size={60} color={colors.gray} />
          <Text style={styles.errorText}>Errand not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.content}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Errand Details</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.statusBadge}>
          <View style={[styles.statusIcon, { backgroundColor: getStatusColor(errand.status) }]}>
            <MaterialIcons name={getStatusIcon(errand.status)} size={20} color={colors.white} />
          </View>
          <Text style={[styles.statusText, { color: getStatusColor(errand.status) }]}>
            {errand.status.charAt(0).toUpperCase() + errand.status.slice(1)}
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.titleSection}>
            <Text style={styles.cardTitle}>{errand.title}</Text>
            {errand.status === 'completed' && (
              <TouchableOpacity style={styles.likeButton} onPress={handleLikeErrand}>
                <MaterialIcons 
                  name={errand.likes?.includes(currentUser?.uid || '') ? "favorite" : "favorite-border"} 
                  size={24} 
                  color={colors.danger} 
                />
                <Text style={styles.likeCount}>{errand.likes?.length || 0}</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.cardDescription}>{errand.description}</Text>

          {/* Map Section */}
          <View style={styles.mapContainer}>
            <Map 
              pickupCoords={errand.pickupLocation}
              deliveryCoords={errand.deliveryLocation}
              runnerCoords={runnerLiveLocation}
              routeCoordinates={routeCoordinates}
            />
            <View style={styles.mapLabels}>
              {errand.distance && (
                <View style={styles.mapLabel}>
                  <MaterialIcons name="straighten" size={14} color={colors.white} />
                  <Text style={styles.mapLabelText}>{errand.distance.toFixed(2)} km</Text>
                </View>
              )}
              {errand.duration && (
                <View style={styles.mapLabel}>
                  <MaterialIcons name="timer" size={14} color={colors.white} />
                  <Text style={styles.mapLabelText}>{Math.round(errand.duration)} min</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="straighten" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Distance</Text>
            </View>
            <Text style={styles.infoValue}>
              {errand.distance ? `${errand.distance.toFixed(2)} km` : 'Calculating...'}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="category" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Category</Text>
            </View>
            <Text style={styles.infoValue}>{errand.category}</Text>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="attach-money" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Amount</Text>
            </View>
            <Text style={[styles.infoValue, { color: colors.success, fontWeight: '600' }]}>
              ${(errand.amount || 0).toFixed(2)}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="location-on" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Location</Text>
            </View>
            <Text style={styles.infoValue}>{errand.location || 'Not specified'}</Text>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="schedule" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Posted</Text>
            </View>
            <Text style={styles.infoValue}>
              {new Date(errand.createdAt).toLocaleDateString()}
            </Text>
          </View>

          {errand.deadline && (
            <View style={styles.infoRow}>
              <View style={styles.infoItem}>
                <MaterialIcons name="event" size={20} color={colors.gray} />
                <Text style={styles.infoLabel}>Deadline</Text>
              </View>
              <Text style={styles.infoValue}>
                {new Date(errand.deadline).toLocaleDateString()}
              </Text>
            </View>
          )}
        </View>

        {renderPricingInfo()}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Client Information</Text>
          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="person" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Name</Text>
            </View>
            <TouchableOpacity 
              style={styles.profileLink}
              onPress={() => navigation.navigate('PublicProfile', { userId: errand.ownerId || errand.clientId })}
            >
              <Text style={[styles.infoValue, { color: colors.primary }]}>
                {ownerInfo?.fullName || errand.clientName || errand.ownerName || 'Unknown'}
              </Text>
              <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>
          
          {ownerInfo && currentUser?.uid !== (errand.ownerId || errand.clientId) && (
            <TouchableOpacity 
              style={styles.messageRow}
              onPress={() => handleStartChat(ownerInfo)}
            >
              <MaterialIcons name="chat" size={20} color={colors.primary} />
              <Text style={styles.messageRowText}>Message Owner</Text>
            </TouchableOpacity>
          )}

          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <MaterialIcons name="phone" size={20} color={colors.gray} />
              <Text style={styles.infoLabel}>Phone</Text>
            </View>
            <Text style={styles.infoValue}>{ownerInfo?.phoneNumber || errand.ownerPhone || 'Not provided'}</Text>
          </View>
        </View>

        {errand.status === 'pending' && (
          <Button
            title="Accept Errand"
            onPress={handleAcceptErrand}
            loading={accepting}
            style={styles.actionButton}
          />
        )}

        {errand.status === 'awaiting_payment' && (
          <View style={styles.card}>
            {currentUser?.uid === (errand.ownerId || errand.clientId) ? (
              <View>
                <Text style={styles.sectionTitle}>Payment Required</Text>
                <Text style={styles.paymentInstruction}>
                  Please transfer the total amount to the app bank account to give the runner a green light to start.
                </Text>
                <View style={styles.bankDetails}>
                  <Text style={styles.bankText}>Bank: FNB ONGWEDIVA</Text>
                  <Text style={styles.bankText}>Acc Name: LIFE START STUDENT ACC</Text>
                  <Text style={styles.bankText}>Acc No: 64287923435</Text>
                  <Text style={styles.bankText}>Branch: 280180</Text>
                  <Text style={styles.bankText}>Swift: FIRNNANX</Text>
                  <Text style={styles.bankText}>Reference: {(errand.id || '').substring(0, 8)}</Text>
                </View>
                <Button
                  title="Confirm Payment Made"
                  onPress={handleConfirmPayment}
                  style={styles.actionButton}
                />
              </View>
            ) : (
              <View style={styles.statusCard}>
                <MaterialIcons name="hourglass-empty" size={40} color={colors.warning} />
                <Text style={styles.statusCardTitle}>Waiting for Client Payment</Text>
                <Text style={styles.statusCardText}>
                  The client has accepted your offer and is now making the payment to the app. You will receive a green light notification once payment is confirmed.
                </Text>
              </View>
            )}
          </View>
        )}

        {errand.status === 'active' && (
          <View style={styles.actionButtons}>
            {currentUser?.uid === errand.runnerId ? (
              <View style={{ width: '100%' }}>
                <View style={styles.greenLightCard}>
                  <MaterialIcons name="check-circle" size={40} color={colors.success} />
                  <Text style={styles.greenLightTitle}>Go Run Errand!</Text>
                  <Text style={styles.greenLightText}>Payment confirmed. You have the green light to complete this task.</Text>
                </View>
                <Button
                  title="Check Out & Request Fees"
                  onPress={handleCompleteErrand}
                  style={styles.actionButton}
                />
              </View>
            ) : (
              <Button
                title="Cancel Errand"
                onPress={handleCancelErrand}
                variant="outline"
                style={styles.actionButton}
              />
            )}
          </View>
        )}

        {errand.status === 'pending_acceptance' && (
          <View style={{ gap: 16 }}>
            {currentUser?.uid === (errand.ownerId || errand.clientId) ? (
              <View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Runner Information</Text>
                  <View style={styles.infoRow}>
                    <View style={styles.infoItem}>
                      <MaterialIcons name="person" size={20} color={colors.gray} />
                      <Text style={styles.infoLabel}>Runner</Text>
                    </View>
                    <TouchableOpacity 
                      style={styles.profileLink}
                      onPress={() => navigation.navigate('PublicProfile', { userId: errand.runnerId })}
                    >
                      <Text style={[styles.infoValue, { color: colors.primary }]}>{errand.runnerName}</Text>
                      <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
                    </TouchableOpacity>
                  </View>

                  {runnerInfo && (
                    <TouchableOpacity 
                      style={styles.messageRow}
                      onPress={() => handleStartChat(runnerInfo)}
                    >
                      <MaterialIcons name="chat" size={20} color={colors.primary} />
                      <Text style={styles.messageRowText}>Message Runner</Text>
                    </TouchableOpacity>
                  )}

                  {/* Live Identity Verification Section */}
                  <View style={styles.verificationSection}>
                    <Text style={styles.verificationTitle}>Runner Identity Verification</Text>
                    <Text style={styles.verificationDesc}>Verify the runner's documents before approving.</Text>
                    
                    {runnerInfo?.identityDocs ? (
                      <View style={styles.docsGrid}>
                        {runnerInfo.identityDocs.front && (
                          <TouchableOpacity 
                            style={styles.docItem}
                            onPress={() => setPreviewDoc(runnerInfo.identityDocs?.front || null)}
                          >
                            <Image source={{ uri: runnerInfo.identityDocs.front }} style={{ width: '100%', height: '100%' }} />
                            <Text style={styles.docLabel}>ID Front</Text>
                          </TouchableOpacity>
                        )}
                        {runnerInfo.identityDocs.back && (
                          <TouchableOpacity 
                            style={styles.docItem}
                            onPress={() => setPreviewDoc(runnerInfo.identityDocs?.back || null)}
                          >
                            <Image source={{ uri: runnerInfo.identityDocs.back }} style={{ width: '100%', height: '100%' }} />
                            <Text style={styles.docLabel}>ID Back</Text>
                          </TouchableOpacity>
                        )}
                        {runnerInfo.residenceDoc && (
                          <TouchableOpacity 
                            style={styles.docItem}
                            onPress={() => setPreviewDoc(runnerInfo.residenceDoc || null)}
                          >
                            <Image source={{ uri: runnerInfo.residenceDoc }} style={{ width: '100%', height: '100%' }} />
                            <Text style={styles.docLabel}>Residence</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ) : (
                      <Text style={styles.noDocsText}>No identity documents available for preview.</Text>
                    )}
                  </View>
                </View>

                <View style={styles.actionButtons}>
                  <Button
                    title="Approve"
                    onPress={handleApproveErrand}
                    style={styles.actionButton}
                  />
                  <Button
                    title="Reject"
                    onPress={handleRejectErrand}
                    variant="outline"
                    style={styles.actionButton}
                  />
                  <Button
                    title="Delete"
                    onPress={handleDeleteErrand}
                    variant="danger"
                    style={styles.actionButton}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.statusCard}>
                <MaterialIcons name="schedule" size={40} color={colors.warning} />
                <Text style={styles.statusCardTitle}>Waiting for Owner Acceptance</Text>
                <Text style={styles.statusCardText}>
                  Your offer has been sent to the errand owner. Wait for their acceptance.
                </Text>
              </View>
            )}
          </View>
        )}

        {currentUser?.role === 'admin' && (
          <View style={[styles.card, { marginTop: 8, borderColor: colors.danger + '40', backgroundColor: colors.danger + '05' }]}>
            <Text style={[styles.sectionTitle, { color: colors.danger, marginBottom: 12 }]}>Admin Controls</Text>
            <View style={{ gap: 10 }}>
              <Button
                title="Edit Errand"
                onPress={handleEditErrandAdmin}
                variant="info"
              />
              <Button
                title="Delete Errand"
                onPress={handleDeleteErrandAdmin}
                variant="danger"
              />
            </View>
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Payment Method Modal */}
      <Modal
        visible={showPaymentModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaymentModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Accept Errand</Text>
              <TouchableOpacity onPress={() => setShowPaymentModal(false)}>
                <MaterialIcons name="close" size={24} color={colors.dark} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              <Text style={styles.sectionTitle}>Cost Breakdown</Text>
              <View style={styles.costCard}>
                <View style={styles.costRow}>
                  <Text style={styles.costLabel}>Errand Base + Dist</Text>
                  <Text style={styles.costValue}>N${calculateTotalCost().errandCost}</Text>
                </View>
                <View style={styles.costRow}>
                  <Text style={styles.costLabel}>Taxi Fee</Text>
                  <Text style={styles.costValue}>N${calculateTotalCost().taxiFee}</Text>
                </View>
                <View style={styles.costRow}>
                  <Text style={styles.costLabel}>Runner Service Fee</Text>
                  <Text style={styles.costValue}>N${calculateTotalCost().runnerServiceFee}</Text>
                </View>
                <View style={styles.costRow}>
                  <Text style={styles.costLabel}>System Service Fee</Text>
                  <Text style={styles.costValue}>N${calculateTotalCost().systemServiceFee}</Text>
                </View>
                <View style={[styles.costRow, styles.totalRow]}>
                  <Text style={styles.totalLabel}>Total</Text>
                  <Text style={styles.totalValue}>N${calculateTotalCost().total}</Text>
                </View>
              </View>

              <Text style={styles.sectionTitle}>Select Payment Method</Text>
              <TouchableOpacity
                style={[
                  styles.paymentMethod,
                  selectedPaymentMethod === 'cash' && styles.selectedPaymentMethod,
                ]}
                onPress={() => setSelectedPaymentMethod('cash')}
              >
                <MaterialIcons
                  name="payments"
                  size={24}
                  color={selectedPaymentMethod === 'cash' ? colors.primary : colors.gray}
                />
                <View style={styles.paymentMethodInfo}>
                  <Text style={styles.paymentMethodTitle}>Cash</Text>
                  <Text style={styles.paymentMethodDesc}>Pay with cash on delivery</Text>
                </View>
                {selectedPaymentMethod === 'cash' && (
                  <MaterialIcons name="check-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.paymentMethod,
                  selectedPaymentMethod === 'mobile' && styles.selectedPaymentMethod,
                ]}
                onPress={() => setSelectedPaymentMethod('mobile')}
              >
                <MaterialIcons
                  name="smartphone"
                  size={24}
                  color={selectedPaymentMethod === 'mobile' ? colors.primary : colors.gray}
                />
                <View style={styles.paymentMethodInfo}>
                  <Text style={styles.paymentMethodTitle}>Mobile Money</Text>
                  <Text style={styles.paymentMethodDesc}>Pay with mobile money</Text>
                </View>
                {selectedPaymentMethod === 'mobile' && (
                  <MaterialIcons name="check-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.paymentMethod,
                  selectedPaymentMethod === 'bank' && styles.selectedPaymentMethod,
                ]}
                onPress={() => setSelectedPaymentMethod('bank')}
              >
                <MaterialIcons
                  name="account-balance"
                  size={24}
                  color={selectedPaymentMethod === 'bank' ? colors.primary : colors.gray}
                />
                <View style={styles.paymentMethodInfo}>
                  <Text style={styles.paymentMethodTitle}>Bank Transfer</Text>
                  <Text style={styles.paymentMethodDesc}>Pay with bank transfer</Text>
                </View>
                {selectedPaymentMethod === 'bank' && (
                  <MaterialIcons name="check-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button
                title="Send Offer"
                onPress={handleConfirmAccept}
                loading={accepting}
                disabled={!selectedPaymentMethod}
              />
            </View>
          </View>
        </View>
      </Modal>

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
  },
  errorText: {
    fontSize: 18,
    color: colors.gray,
    marginTop: 16,
  },
  content: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.dark,
    flex: 1,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 32,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    margin: 20,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.white,
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.dark,
    flex: 1,
  },
  titleSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  likeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#FFF0F0',
  },
  likeCount: {
    marginLeft: 4,
    fontSize: 16,
    fontWeight: '600',
    color: colors.danger,
  },
  cardDescription: {
    fontSize: 16,
    color: colors.gray,
    lineHeight: 24,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 14,
    color: colors.gray,
    marginLeft: 8,
  },
  infoValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '500',
  },
  pricingCard: {
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border + '20',
  },
  pricingLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  pricingValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '500',
  },
  totalRow: {
    borderBottomWidth: 0,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 2,
    borderTopColor: colors.border,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.dark,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primary,
  },
  paymentMethodInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: colors.background,
    padding: 10,
    borderRadius: 8,
  },
  paymentMethodText: {
    fontSize: 12,
    color: colors.gray,
    marginLeft: 8,
    fontWeight: '600',
  },
  costCard: {
    backgroundColor: colors.background,
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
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
    color: colors.dark,
    fontWeight: '500',
  },
  actionButton: {
    marginHorizontal: 20,
    marginBottom: 12,
  },
  actionButtons: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  paymentInstruction: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 16,
    lineHeight: 20,
  },
  bankDetails: {
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 8,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E9ECEF',
  },
  bankText: {
    fontSize: 14,
    color: colors.dark,
    marginBottom: 4,
    fontWeight: '500',
  },
  greenLightCard: {
    backgroundColor: '#E8F5E9',
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  greenLightTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2E7D32',
    marginTop: 10,
    marginBottom: 4,
  },
  greenLightText: {
    fontSize: 14,
    color: '#4CAF50',
    textAlign: 'center',
  },
  statusCard: {
    backgroundColor: colors.white,
    margin: 20,
    padding: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  statusCardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginTop: 12,
    marginBottom: 8,
  },
  statusCardText: {
    fontSize: 14,
    color: colors.gray,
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
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.dark,
  },
  modalBody: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  costCard: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  costLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  costValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '600',
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.dark,
  },
  pricingCard: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  pricingLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  pricingValue: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '600',
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.dark,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primary,
  },
  paymentMethodInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  paymentMethodText: {
    marginLeft: 8,
    fontSize: 12,
    color: colors.gray,
    fontWeight: '600',
  },
  verificationSection: {
    marginTop: 20,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  verificationTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.dark,
    marginBottom: 4,
  },
  verificationDesc: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 12,
  },
  docsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  docItem: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  docLabel: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 4,
  },
  noDocsText: {
    fontSize: 12,
    color: colors.danger,
    fontStyle: 'italic',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  messageRowText: {
    marginLeft: 8,
    fontSize: 14,
    color: colors.primary,
    fontWeight: '600',
  },
  profileLink: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paymentMethod: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  selectedPaymentMethod: {
    borderColor: colors.primary,
    backgroundColor: `${colors.primary}10`,
  },
  paymentMethodInfo: {
    flex: 1,
    marginLeft: 12,
  },
  paymentMethodTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  paymentMethodDesc: {
    fontSize: 14,
    color: colors.gray,
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  profileLink: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 8,
  },
  messageRowText: {
    marginLeft: 8,
    fontSize: 14,
    color: colors.primary,
    fontWeight: '600',
  },
  verificationSection: {
    marginTop: 20,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  verificationTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  verificationDesc: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 16,
  },
  docsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  docItem: {
    flex: 1,
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  docLabel: {
    marginTop: 4,
    fontSize: 12,
    color: colors.dark,
    fontWeight: '500',
  },
  noDocsText: {
    fontSize: 12,
    color: colors.gray,
    fontStyle: 'italic',
    textAlign: 'center',
    padding: 12,
  },
  mapContainer: {
    height: 200,
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    marginVertical: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  mapLabels: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  mapLabel: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mapLabelText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '600',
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

export default ErrandDetailsScreen;
