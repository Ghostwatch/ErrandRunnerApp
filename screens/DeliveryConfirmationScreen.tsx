import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRoute, useNavigation } from '@react-navigation/native';
import { ref, onValue, off, update, push } from 'firebase/database';
import { database } from '../firebaseConfig';
import { Errand } from '../types';
import { colors } from '../constants/colors';
import Button from '../components/Button';
import { getCurrentLocation } from '../utils/permissions';

const DeliveryConfirmationScreen: React.FC = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { errandId } = route.params as { errandId: string };
  
  const [errand, setErrand] = useState<Errand | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    loadErrand();
    getCurrentUserLocation();
    return () => {
      const errandRef = ref(database, `errands/${errandId}`);
      off(errandRef);
    };
  }, [errandId]);

  const loadErrand = () => {
    const errandRef = ref(database, `errands/${errandId}`);
    onValue(errandRef, (snapshot) => {
      if (snapshot.exists()) {
        setErrand({ id: errandId, ...snapshot.val() });
      }
    });
  };

  const getCurrentUserLocation = async () => {
    const location = await getCurrentLocation();
    if (location) {
      setCurrentLocation(location);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!errand) return;

    setLoading(true);
    try {
      const location = await getCurrentLocation();

      await update(ref(database, `errands/${errandId}`), {
        status: 'completed',
        deliveryLocation: location,
        deliveredAt: new Date().toISOString(),
      });

      // Send notification to client
      await push(ref(database, `notifications/${errand.clientId}`), {
        type: 'success',
        title: 'Errand Delivered',
        message: `"${errand.title}" has been successfully delivered!`,
        timestamp: new Date().toISOString(),
        read: false,
      });

      Alert.alert(
        'Success',
        'Errand marked as delivered successfully!',
        [
          {
            text: 'OK',
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to confirm delivery. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateLocation = async () => {
    const location = await getCurrentLocation();
    if (location) {
      setCurrentLocation(location);
      Alert.alert('Location Updated', 'Your current location has been updated.');
    }
  };

  if (!errand) {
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
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
        </TouchableOpacity>
        <Text style={styles.title}>Confirm Delivery</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="local-shipping" size={32} color={colors.primary} />
            <Text style={styles.cardTitle}>Delivery Details</Text>
          </View>
          <View style={styles.cardContent}>
            <Text style={styles.errandTitle}>{errand.title}</Text>
            <Text style={styles.description}>{errand.description}</Text>
            
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Delivery Address</Text>
              <Text style={styles.addressText}>{errand.location}</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Payment Method</Text>
              <View style={styles.paymentInfo}>
                <MaterialIcons
                  name={
                    errand.paymentMethod === 'cash'
                      ? 'payments'
                      : errand.paymentMethod === 'mobile'
                      ? 'smartphone'
                      : 'account-balance'
                  }
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.paymentText}>
                  {errand.paymentMethod === 'cash' ? 'Cash' : errand.paymentMethod === 'mobile' ? 'Mobile Money' : 'Bank Transfer'}
                </Text>
              </View>
            </View>

            {errand.costs && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Total Cost</Text>
                <Text style={styles.costText}>{errand.costs.total}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="location-on" size={32} color={colors.success} />
            <Text style={styles.cardTitle}>Your Location</Text>
          </View>
          <View style={styles.cardContent}>
            {currentLocation ? (
              <>
                <View style={styles.locationRow}>
                  <Text style={styles.locationLabel}>Latitude:</Text>
                  <Text style={styles.locationValue}>{currentLocation.latitude.toFixed(6)}</Text>
                </View>
                <View style={styles.locationRow}>
                  <Text style={styles.locationLabel}>Longitude:</Text>
                  <Text style={styles.locationValue}>{currentLocation.longitude.toFixed(6)}</Text>
                </View>
                <TouchableOpacity style={styles.updateLocationButton} onPress={handleUpdateLocation}>
                  <MaterialIcons name="refresh" size={20} color={colors.primary} />
                  <Text style={styles.updateLocationText}>Update Location</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={styles.getLocationButton} onPress={handleUpdateLocation}>
                <MaterialIcons name="location-searching" size={24} color={colors.white} />
                <Text style={styles.getLocationText}>Get Current Location</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="check-circle" size={32} color={colors.success} />
            <Text style={styles.cardTitle}>Delivery Checklist</Text>
          </View>
          <View style={styles.cardContent}>
            <View style={styles.checklistItem}>
              <MaterialIcons name="check-box" size={24} color={colors.success} />
              <Text style={styles.checklistText}>Errand completed</Text>
            </View>
            <View style={styles.checklistItem}>
              <MaterialIcons name="check-box" size={24} color={colors.success} />
              <Text style={styles.checklistText}>Items delivered</Text>
            </View>
            <View style={styles.checklistItem}>
              <MaterialIcons name="check-box" size={24} color={colors.success} />
              <Text style={styles.checklistText}>Payment received</Text>
            </View>
          </View>
        </View>

        <Button
          title="Confirm Delivery"
          onPress={handleConfirmDelivery}
          loading={loading}
          style={styles.confirmButton}
        />

        <Text style={styles.warningText}>
          By confirming delivery, you certify that the errand has been completed successfully and all items have been delivered.
        </Text>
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
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginLeft: 12,
  },
  cardContent: {
    padding: 16,
  },
  errandTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 16,
    lineHeight: 20,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.gray,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  addressText: {
    fontSize: 16,
    color: colors.dark,
    fontWeight: '500',
  },
  paymentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paymentText: {
    fontSize: 16,
    color: colors.dark,
    fontWeight: '600',
    marginLeft: 8,
  },
  costText: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.primary,
  },
  locationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  locationLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  locationValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.dark,
  },
  updateLocationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${colors.primary}10`,
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
  },
  updateLocationText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 8,
  },
  getLocationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    padding: 16,
    borderRadius: 8,
  },
  getLocationText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.white,
    marginLeft: 8,
  },
  checklistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  checklistText: {
    fontSize: 16,
    color: colors.dark,
    marginLeft: 12,
  },
  confirmButton: {
    marginBottom: 16,
  },
  warningText: {
    fontSize: 12,
    color: colors.gray,
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 20,
  },
});

export default DeliveryConfirmationScreen;
