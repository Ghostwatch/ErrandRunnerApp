import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, push, off, get, update, onValue } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { User, Errand } from '../types';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';
import { getRouteInfo, calculatePricing } from '../utils/maps';
import * as Location from 'expo-location';

const PostErrandScreen: React.FC<{ navigation: any, route: any }> = ({ navigation, route }) => {
  const { errandId, isEditing } = route?.params || {};
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: '',
    budget: '',
    pickupLocation: '',
    deliveryLocation: '',
    deadline: '',
  });
  const [loading, setLoading] = useState(false);
  const [distance, setDistance] = useState<number | null>(null);
  const [pricing, setPricing] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'wallet' | 'card' | 'bank'>('wallet');
  const [pickupCoords, setPickupCoords] = useState<{lat: number, lng: number} | null>(null);
  const [deliveryCoords, setDeliveryCoords] = useState<{lat: number, lng: number} | null>(null);
  const [locationSuggestions, setLocationSuggestions] = useState<any[]>([]);
  const [activeInput, setActiveInput] = useState<'pickup' | 'delivery' | null>(null);
  const [categories, setCategories] = useState<{ name: string; label: string }[]>([]);

  useEffect(() => {
    // Load errand data if editing
    if (isEditing && errandId) {
      const loadErrand = async () => {
        try {
          const errandRef = ref(database, `errands/${errandId}`);
          const snapshot = await get(errandRef);
          if (snapshot.exists()) {
            const errand = snapshot.val() as Errand;
            setFormData({
              title: errand.title,
              description: errand.description,
              category: errand.category,
              budget: errand.amount.toString(),
              pickupLocation: (errand.pickupLocation as any).address || '',
              deliveryLocation: (errand.deliveryLocation as any).address || '',
              deadline: errand.deadline || '',
            });
            setPickupCoords({
              lat: (errand.pickupLocation as any).latitude,
              lng: (errand.pickupLocation as any).longitude
            });
            setDeliveryCoords({
              lat: (errand.deliveryLocation as any).latitude,
              lng: (errand.deliveryLocation as any).longitude
            });
            setDistance(errand.distance || null);
            setPricing(errand.costs || null);
          }
        } catch (error) {
          console.error('Error loading errand for edit:', error);
          Alert.alert('Error', 'Failed to load errand details');
        }
      };
      loadErrand();
    }
  }, [isEditing, errandId]);

  useEffect(() => {
    // Fetch categories from database
    const categoriesRef = ref(database, 'settings/categories');
    const unsubscribe = onValue(categoriesRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const catList = Object.values(data) as { name: string; label: string }[];
        setCategories(catList);
      }
    });

    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Permission to access location was denied');
        return;
      }

      if (!isEditing) {
        let location = await Location.getCurrentPositionAsync({});
        setPickupCoords({
          lat: location.coords.latitude,
          lng: location.coords.longitude
        });
        setFormData(prev => ({ ...prev, pickupLocation: 'Current Location' }));
      }
    })();
  }, []);

  const handleLocationSearch = async (text: string, type: 'pickup' | 'delivery') => {
    updateFormData(type === 'pickup' ? 'pickupLocation' : 'deliveryLocation', text);
    setActiveInput(type);
    
    if (text.length > 2) {
      try {
        // Use Nominatim API to fetch real location suggestions in Namibia
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&countrycodes=na&format=json&addressdetails=1&limit=5`,
          {
            headers: {
              'User-Agent': 'ErrandRunnerApp/1.0',
            },
          }
        );

        if (!response.ok) throw new Error('Failed to fetch suggestions');

        const data = await response.json();
        const suggestions = data.map((item: any) => ({
          name: item.display_name,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
        }));
        setLocationSuggestions(suggestions);
      } catch (error) {
        console.error('Error fetching location suggestions:', error);
        // Fallback or empty state
        setLocationSuggestions([]);
      }
    } else {
      setLocationSuggestions([]);
    }
  };

  const handleSelectLocation = async (item: any) => {
    if (activeInput === 'pickup') {
      setPickupCoords({ lat: item.lat, lng: item.lng });
      updateFormData('pickupLocation', item.name);
      
      if (deliveryCoords) {
        await handleCalculateDistance(item.lat, item.lng, deliveryCoords.lat, deliveryCoords.lng);
      }
    } else {
      setDeliveryCoords({ lat: item.lat, lng: item.lng });
      updateFormData('deliveryLocation', item.name);
      
      if (pickupCoords) {
        await handleCalculateDistance(pickupCoords.lat, pickupCoords.lng, item.lat, item.lng);
      }
    }
    setLocationSuggestions([]);
    setActiveInput(null);
  };

  const handleCalculateDistance = async (lat1: number, lng1: number, lat2: number, lng2: number) => {
    const route = await getRouteInfo(lat1, lng1, lat2, lng2);
    if (route) {
      setDistance(route.distance);
      const priceDetails = await calculatePricing(route.distance);
      setPricing(priceDetails);
      setFormData(prev => ({ ...prev, budget: priceDetails.total.toString() }));
    }
  };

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

  const loadUserData = async (uid: string) => {
    const userRef = ref(database, `users/${uid}`);
    // Load user data - simplified for now
    setCurrentUser({
      uid,
      email: '',
      fullName: 'User Name',
      role: 'client',
      status: 'verified',
      createdAt: new Date().toISOString(),
    } as User);
  };

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const validateForm = (): boolean => {
    if (!formData.title.trim()) {
      Alert.alert('Error', 'Please enter a title');
      return false;
    }
    if (!formData.description.trim()) {
      Alert.alert('Error', 'Please enter a description');
      return false;
    }
    if (!formData.category) {
      Alert.alert('Error', 'Please select a category');
      return false;
    }
    if (!formData.budget || parseFloat(formData.budget) <= 0) {
      Alert.alert('Error', 'Please enter a valid budget');
      return false;
    }
    if (!formData.pickupLocation.trim()) {
      Alert.alert('Error', 'Please enter a pickup location');
      return false;
    }
    if (!formData.deliveryLocation.trim()) {
      Alert.alert('Error', 'Please enter a delivery location');
      return false;
    }
    if (!formData.deadline) {
      Alert.alert('Error', 'Please select a deadline');
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm() || !currentUser) return;

    setLoading(true);
    try {
      const errandData = {
        title: formData.title,
        description: formData.description,
        category: formData.category,
        amount: parseFloat(formData.budget),
        pickupLocation: {
          latitude: pickupCoords?.lat || 0,
          longitude: pickupCoords?.lng || 0,
          address: formData.pickupLocation,
        },
        deliveryLocation: {
          latitude: deliveryCoords?.lat || 0,
          longitude: deliveryCoords?.lng || 0,
          address: formData.deliveryLocation,
        },
        distance: distance,
        costs: pricing,
        deadline: formData.deadline,
        updatedAt: new Date().toISOString(),
      };

      if (isEditing && errandId) {
        await update(ref(database, `errands/${errandId}`), errandData);
        Alert.alert('Success', 'Errand updated successfully', [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]);
      } else {
        const newErrandData = {
          ...errandData,
          clientId: currentUser.uid,
          clientName: currentUser.fullName,
          ownerPhone: currentUser.phoneNumber || 'Not provided',
          ownerAddress: currentUser.address || 'Not provided',
          ownerId: currentUser.uid,
          ownerEmail: currentUser.email,
          ownerName: currentUser.fullName,
          status: 'pending',
          createdAt: new Date().toISOString(),
        };
        await push(ref(database, 'errands'), newErrandData);
        Alert.alert('Success', 'Your errand has been posted successfully', [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]);
      }
    } catch (error) {
      console.error('Submit errand error:', error);
      Alert.alert('Error', 'Failed to save errand');
    } finally {
      setLoading(false);
    }
  };

  const renderCategoryOption = (category: { name: string; label: string }) => (
    <TouchableOpacity
      key={category.name}
      style={[
        styles.categoryOption,
        formData.category === category.name && styles.categoryOptionSelected,
      ]}
      onPress={() => updateFormData('category', category.name)}
    >
      <Text style={[
        styles.categoryOptionText,
        formData.category === category.name && styles.categoryOptionTextSelected,
      ]}>
        {category.label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
          </TouchableOpacity>
          <Text style={styles.title}>{isEditing ? 'Edit Errand' : 'Post New Errand'}</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView 
          style={styles.content} 
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
        >
          <View style={styles.form}>
            <Input
              label="Errand Title"
              value={formData.title}
              onChangeText={(value) => updateFormData('title', value)}
              placeholder="What do you need help with?"
            />

            <Input
              label="Description"
              value={formData.description}
              onChangeText={(value) => updateFormData('description', value)}
              placeholder="Provide more details about the task..."
              multiline
              numberOfLines={4}
            />

            <Text style={styles.label}>Category</Text>
            <View style={styles.categoriesContainer}>
              {categories.map(renderCategoryOption)}
            </View>

            <Input
              label="Budget (N$)"
              value={formData.budget}
              onChangeText={(value) => updateFormData('budget', value)}
              placeholder="0.00"
              keyboardType="numeric"
            />

            <Input
              label="Pickup Location"
              value={formData.pickupLocation}
              onChangeText={(value) => handleLocationSearch(value, 'pickup')}
              placeholder="Enter pickup location"
              icon={<MaterialIcons name="location-on" size={20} color={colors.primary} />}
            />

            {activeInput === 'pickup' && locationSuggestions.length > 0 && (
              <View style={styles.dropdownContainer}>
                <ScrollView style={styles.dropdown} keyboardShouldPersistTaps="always">
                  {locationSuggestions.map((item, index) => (
                    <TouchableOpacity key={index} style={styles.dropdownItem} onPress={() => handleSelectLocation(item)}>
                      <MaterialIcons name="place" size={18} color={colors.primary} />
                      <View style={styles.dropdownItemTextContainer}>
                        <Text style={styles.dropdownText}>{item.name}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            <Input
              label="Delivery Location"
              value={formData.deliveryLocation}
              onChangeText={(value) => handleLocationSearch(value, 'delivery')}
              placeholder="Enter delivery location"
              icon={<MaterialIcons name="map" size={20} color={colors.info} />}
            />

            {activeInput === 'delivery' && locationSuggestions.length > 0 && (
              <View style={styles.dropdownContainer}>
                <ScrollView style={styles.dropdown} keyboardShouldPersistTaps="always">
                  {locationSuggestions.map((item, index) => (
                    <TouchableOpacity key={index} style={styles.dropdownItem} onPress={() => handleSelectLocation(item)}>
                      <MaterialIcons name="place" size={18} color={colors.info} />
                      <View style={styles.dropdownItemTextContainer}>
                        <Text style={styles.dropdownText}>{item.name}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {distance !== null && (
              <View style={styles.distanceInfo}>
                <View style={styles.distanceHeader}>
                  <MaterialIcons name="straighten" size={20} color="#2196F3" />
                  <Text style={styles.distanceText}>
                    Distance: {distance.toFixed(2)} km
                  </Text>
                </View>
                {pricing && (
                  <View style={styles.pricingBreakdown}>
                    <Text style={styles.pricingTitle}>Cost Breakdown:</Text>
                    <View style={styles.pricingRow}>
                      <Text style={styles.pricingLabel}>Errand Base + Dist:</Text>
                      <Text style={styles.pricingValue}>N${pricing.errandCost}</Text>
                    </View>
                    <View style={styles.pricingRow}>
                      <Text style={styles.pricingLabel}>Taxi Fee:</Text>
                      <Text style={styles.pricingValue}>N${pricing.taxiFee}</Text>
                    </View>
                    <View style={styles.pricingRow}>
                      <Text style={styles.pricingLabel}>Runner Service Fee:</Text>
                      <Text style={styles.pricingValue}>N${pricing.runnerServiceFee}</Text>
                    </View>
                    <View style={styles.pricingRow}>
                      <Text style={styles.pricingLabel}>System Fee:</Text>
                      <Text style={styles.pricingValue}>N${pricing.systemServiceFee}</Text>
                    </View>
                    <View style={[styles.pricingRow, styles.totalRow]}>
                      <Text style={styles.totalLabel}>Total Budget:</Text>
                      <Text style={styles.totalValue}>N${pricing.total}</Text>
                    </View>
                  </View>
                )}
              </View>
            )}

            <Input
              label="Deadline (Optional)"
              value={formData.deadline}
              onChangeText={(value) => updateFormData('deadline', value)}
              placeholder="Select deadline"
            />

            <View style={styles.actions}>
              <Button
                title={isEditing ? "Update Errand" : "Post Errand"}
                onPress={handleSubmit}
                loading={loading}
                style={styles.submitButton}
              />
              <Button
                title="Cancel"
                onPress={() => navigation.goBack()}
                variant="outline"
                style={styles.cancelButton}
              />
              <View style={{ height: 40 }} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  form: {
    flex: 1,
  },
  label: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.dark,
    marginBottom: 12,
    marginTop: 8,
  },
  categoriesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  categoryOption: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.border,
  },
  categoryOptionSelected: {
    backgroundColor: colors.primary,
  },
  categoryOptionText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.gray,
  },
  categoryOptionTextSelected: {
    color: colors.white,
  },
  actions: {
    marginTop: 24,
    gap: 12,
  },
  submitButton: {
    flex: 1,
  },
  cancelButton: {
    flex: 1,
  },
  distanceInfo: {
    backgroundColor: colors.info + '15',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.info + '30',
  },
  distanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  distanceText: {
    fontSize: 16,
    color: colors.info,
    fontWeight: '700',
  },
  pricingBreakdown: {
    borderTopWidth: 1,
    borderTopColor: colors.info + '30',
    paddingTop: 12,
  },
  pricingTitle: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '700',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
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
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.info + '30',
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
  dropdownContainer: {
    backgroundColor: colors.white,
    borderRadius: 12,
    marginTop: -10,
    marginBottom: 10,
    maxHeight: 200,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    zIndex: 1000,
  },
  dropdown: {
    padding: 4,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dropdownItemTextContainer: {
    marginLeft: 12,
  },
  dropdownText: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '500',
  },
  dropdownSubtext: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 2,
  },
});

export default PostErrandScreen;
