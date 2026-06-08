import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { push, ref, onValue } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';

const AddErrandScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'groceries' as string,
    amount: '',
    pickupAddress: '',
    deliveryAddress: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const categories = [
    { id: 'groceries', name: 'Groceries', icon: 'shopping-basket' },
    { id: 'delivery', name: 'Package Delivery', icon: 'local-shipping' },
    { id: 'cleaning', name: 'Cleaning', icon: 'cleaning-services' },
    { id: 'laundry', name: 'Laundry', icon: 'local-laundry-service' },
    { id: 'pet_care', name: 'Pet Care', icon: 'pets' },
    { id: 'other', name: 'Other', icon: 'more-horiz' },
  ];

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.title.trim()) {
      newErrors.title = 'Errand title is required';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'Description is required';
    }

    if (!formData.amount.trim()) {
      newErrors.amount = 'Amount is required';
    } else if (isNaN(parseFloat(formData.amount))) {
      newErrors.amount = 'Invalid amount';
    }

    if (!formData.pickupAddress.trim()) {
      newErrors.pickupAddress = 'Pickup address is required';
    }

    if (!formData.deliveryAddress.trim()) {
      newErrors.deliveryAddress = 'Delivery address is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) {
        Alert.alert('Error', 'You must be logged in to post an errand');
        return;
      }

      // Fetch user details from database
      const userRef = ref(database, `users/${user.uid}`);
      const userSnapshot = await new Promise<any>((resolve) => {
        onValue(userRef, resolve, { onlyOnce: true });
      });

      const userData = userSnapshot?.val() || {};

      const errandData = {
        title: formData.title,
        description: formData.description,
        category: formData.category,
        amount: parseFloat(formData.amount),
        pickupAddress: formData.pickupAddress,
        deliveryAddress: formData.deliveryAddress,
        notes: formData.notes,
        ownerId: user.uid,
        ownerEmail: user.email,
        ownerName: userData.fullName || 'Unknown',
        ownerPhone: userData.phoneNumber || userData.phone || 'Not provided',
        ownerAddress: userData.address || 'Not provided',
        status: 'pending',
        createdAt: new Date().toISOString(),
        costs: {
          serviceFee: (parseFloat(formData.amount) * 0.1).toFixed(2),
          total: (parseFloat(formData.amount) + 26 + parseFloat(formData.amount) * 0.1).toFixed(2),
        },
      };

      await push(ref(database, 'errands'), errandData);

      Alert.alert('Success', 'Errand posted successfully');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to post errand');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <MaterialIcons name="add-circle" size={48} color={colors.primary} />
          <Text style={styles.title}>Post New Errand</Text>
          <Text style={styles.subtitle}>Fill in the details below</Text>
        </View>

        <View style={styles.formCard}>
          <Input
            label="Errand Title"
            value={formData.title}
            onChangeText={(value) => updateFormData('title', value)}
            placeholder="What do you need help with?"
            error={errors.title}
          />

          <Input
            label="Description"
            value={formData.description}
            onChangeText={(value) => updateFormData('description', value)}
            placeholder="Describe the errand in detail"
            multiline
            numberOfLines={4}
            error={errors.description}
          />

          <View style={styles.categoryContainer}>
            <Text style={styles.categoryLabel}>Category</Text>
            <View style={styles.categoryGrid}>
              {categories.map((category) => (
                <TouchableOpacity
                  key={category.id}
                  style={[
                    styles.categoryCard,
                    formData.category === category.id && styles.categoryCardSelected,
                  ]}
                  onPress={() => updateFormData('category', category.id)}
                >
                  <MaterialIcons
                    name={category.icon as any}
                    size={28}
                    color={formData.category === category.id ? colors.white : colors.gray}
                  />
                  <Text
                    style={[
                      styles.categoryName,
                      formData.category === category.id && styles.categoryNameSelected,
                    ]}
                  >
                    {category.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <Input
            label="Amount (N$)"
            value={formData.amount}
            onChangeText={(value) => updateFormData('amount', value)}
            placeholder="Enter amount you're willing to pay"
            keyboardType="decimal-pad"
            error={errors.amount}
          />

          <Input
            label="Pickup Address"
            value={formData.pickupAddress}
            onChangeText={(value) => updateFormData('pickupAddress', value)}
            placeholder="Enter pickup location"
            multiline
            numberOfLines={2}
            error={errors.pickupAddress}
          />

          <Input
            label="Delivery Address"
            value={formData.deliveryAddress}
            onChangeText={(value) => updateFormData('deliveryAddress', value)}
            placeholder="Enter delivery location"
            multiline
            numberOfLines={2}
            error={errors.deliveryAddress}
          />

          <Input
            label="Additional Notes (Optional)"
            value={formData.notes}
            onChangeText={(value) => updateFormData('notes', value)}
            placeholder="Any special instructions?"
            multiline
            numberOfLines={3}
          />

          <View style={styles.costInfo}>
            <MaterialIcons name="info" size={20} color={colors.info} />
            <Text style={styles.costInfoText}>
              Total cost includes: Errand amount + Taxi (N$26) + 10% service fee
            </Text>
          </View>

          <Button
            title="Post Errand"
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
  scrollContent: {
    padding: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.dark,
    marginTop: 16,
  },
  subtitle: {
    fontSize: 16,
    color: colors.gray,
    marginTop: 4,
  },
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  categoryContainer: {
    marginBottom: 16,
  },
  categoryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryCard: {
    width: '48%',
    backgroundColor: colors.light,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  categoryCardSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.gray,
    marginTop: 8,
    textAlign: 'center',
  },
  categoryNameSelected: {
    color: colors.white,
  },
  costInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.info + '20',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  costInfoText: {
    flex: 1,
    fontSize: 14,
    color: colors.info,
    marginLeft: 8,
  },
  submitButton: {
    marginTop: 8,
  },
  cancelButton: {
    marginTop: 12,
  },
});

export default AddErrandScreen;
