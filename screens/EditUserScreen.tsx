import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off, update, get } from 'firebase/database';
import { database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import { User } from '../types';
import Input from '../components/Input';
import Button from '../components/Button';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';

interface EditUserScreenProps {
  route: {
    params: {
      userId: string;
    };
  };
  navigation: any;
}

const EditUserScreen: React.FC<EditUserScreenProps> = ({ route, navigation }) => {
  const { userId } = route.params;
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phoneNumber: '',
    address: '',
    role: 'client' as 'admin' | 'runner' | 'client',
    status: 'pending' as 'pending' | 'verified' | 'suspended',
    vehicleType: '',
    avatar: '',
    bankDetails: {
      bankName: '',
      accountNumber: '',
      accountName: '',
      branchCode: '',
    },
    identityDocs: {
      front: '',
      back: '',
      pdf: '',
    },
    residenceDoc: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const userRef = ref(database, `users/${userId}`);
    // Use onValue for real-time updates while editing
    const unsubscribe = onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const userData = snapshot.val();
        setFormData({
          fullName: userData.fullName,
          email: userData.email,
          phoneNumber: userData.phoneNumber,
          address: userData.address,
          role: userData.role,
          status: userData.status || 'pending',
          vehicleType: userData.vehicleType || '',
          avatar: userData.avatar || '',
          bankDetails: userData.bankDetails || {
            bankName: '',
            accountNumber: '',
            accountName: '',
            branchCode: '',
          },
          identityDocs: userData.identityDocs || {
            front: '',
            back: '',
            pdf: '',
          },
          residenceDoc: userData.residenceDoc || '',
        });
        setLoading(false);
      }
    });

    return () => off(userRef);
  }, [userId]);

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
      setFormData(prev => ({ ...prev, avatar: `data:image/jpeg;base64,${result.assets[0].base64}` }));
    }
  };

  const pickDocImage = async (side: 'front' | 'back') => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.5,
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      setFormData(prev => ({
        ...prev,
        identityDocs: {
          ...prev.identityDocs,
          [side]: `data:image/jpeg;base64,${result.assets[0].base64}`,
        }
      }));
    }
  };

  const pickResidenceDoc = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.5,
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      setFormData(prev => ({
        ...prev,
        residenceDoc: `data:image/jpeg;base64,${result.assets[0].base64}`
      }));
    }
  };

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    if (!formData.phoneNumber.trim()) {
      newErrors.phoneNumber = 'Phone number is required';
    }

    if (!formData.address.trim()) {
      newErrors.address = 'Address is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validateForm()) return;

    setSaving(true);
    try {
      const updates: Record<string, any> = {
        fullName: formData.fullName,
        email: formData.email,
        phoneNumber: formData.phoneNumber,
        address: formData.address,
        role: formData.role,
        status: formData.status,
        avatar: formData.avatar,
        bankDetails: formData.bankDetails,
        identityDocs: formData.identityDocs,
        residenceDoc: formData.residenceDoc,
        vehicleType: formData.role === 'runner' ? formData.vehicleType : null,
        updatedAt: new Date().toISOString(),
      };

      await update(ref(database, `users/${userId}`), updates);
      Alert.alert('Success', 'User updated successfully');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to update user');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading user data...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <MaterialIcons name="edit" size={48} color={colors.primary} />
          <Text style={styles.title}>Edit User</Text>
          <Text style={styles.subtitle}>Update user information</Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.avatarPickerContainer}>
            <TouchableOpacity onPress={pickImage} style={styles.avatarPicker}>
              {formData.avatar ? (
                <Image source={{ uri: formData.avatar }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: colors.primary + '20' }]}>
                  <MaterialIcons name="person" size={40} color={colors.primary} />
                </View>
              )}
              <View style={styles.cameraIconContainer}>
                <MaterialIcons name="camera-alt" size={16} color={colors.white} />
              </View>
            </TouchableOpacity>
            <Text style={styles.avatarPickerLabel}>User Profile Photo</Text>
          </View>

          <Input
            label="Full Name"
            value={formData.fullName}
            onChangeText={(value) => updateFormData('fullName', value)}
            placeholder="Enter full name"
            autoCapitalize="words"
            error={errors.fullName}
          />

          <Input
            label="Email Address"
            value={formData.email}
            onChangeText={(value) => updateFormData('email', value)}
            placeholder="Enter email address"
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />

          <Input
            label="Phone Number"
            value={formData.phoneNumber}
            onChangeText={(value) => updateFormData('phoneNumber', value)}
            placeholder="Enter phone number"
            keyboardType="phone-pad"
            error={errors.phoneNumber}
          />

          <Input
            label="Address"
            value={formData.address}
            onChangeText={(value) => updateFormData('address', value)}
            placeholder="Enter address"
            multiline
            numberOfLines={3}
            error={errors.address}
          />

          <View style={styles.roleContainer}>
            <Text style={styles.roleLabel}>User Role</Text>
            <View style={styles.roleOptions}>
              {(['client', 'runner', 'admin'] as const).map((role) => (
                <TouchableOpacity
                  key={role}
                  style={[
                    styles.roleOption,
                    formData.role === role && styles.roleOptionSelected,
                  ]}
                  onPress={() => updateFormData('role', role)}
                >
                  <MaterialIcons
                    name={
                      role === 'admin'
                        ? 'admin-panel-settings'
                        : role === 'runner'
                        ? 'directions-run'
                        : 'shopping-cart'
                    }
                    size={24}
                    color={formData.role === role ? colors.white : colors.gray}
                  />
                  <Text
                    style={[
                      styles.roleOptionText,
                      formData.role === role && styles.roleOptionTextSelected,
                    ]}
                  >
                    {role.charAt(0).toUpperCase() + role.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.roleContainer}>
            <Text style={styles.roleLabel}>Account Status</Text>
            <View style={styles.roleOptions}>
              {['pending', 'verified', 'suspended'].map((status) => (
                <TouchableOpacity
                  key={status}
                  style={[
                    styles.roleOption,
                    formData.status === status && {
                      backgroundColor: 
                        status === 'verified' ? colors.success :
                        status === 'suspended' ? colors.danger :
                        colors.warning
                    },
                  ]}
                  onPress={() => updateFormData('status', status as any)}
                >
                  <MaterialIcons
                    name={
                      status === 'verified'
                        ? 'verified'
                        : status === 'suspended'
                        ? 'block'
                        : 'pending'
                    }
                    size={20}
                    color={formData.status === status ? colors.white : colors.gray}
                  />
                  <Text
                    style={[
                      styles.roleOptionText,
                      formData.status === status && styles.roleOptionTextSelected,
                    ]}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Bank Details Section */}
          <View style={styles.roleContainer}>
            <Text style={styles.roleLabel}>Bank Payout Details</Text>
            <Input
              label="Bank Name"
              value={formData.bankDetails.bankName}
              onChangeText={(value) => setFormData(prev => ({ ...prev, bankDetails: { ...prev.bankDetails, bankName: value } }))}
              placeholder="e.g. FNB Namibia"
            />
            <Input
              label="Account Number"
              value={formData.bankDetails.accountNumber}
              onChangeText={(value) => setFormData(prev => ({ ...prev, bankDetails: { ...prev.bankDetails, accountNumber: value } }))}
              placeholder="Enter account number"
              keyboardType="numeric"
            />
            <Input
              label="Account Holder Name"
              value={formData.bankDetails.accountName}
              onChangeText={(value) => setFormData(prev => ({ ...prev, bankDetails: { ...prev.bankDetails, accountName: value } }))}
              placeholder="Enter account holder name"
            />
            <Input
              label="Branch Code"
              value={formData.bankDetails.branchCode}
              onChangeText={(value) => setFormData(prev => ({ ...prev, bankDetails: { ...prev.bankDetails, branchCode: value } }))}
              placeholder="Enter branch code"
              keyboardType="numeric"
            />
          </View>

          {/* Verification Documents Section */}
          <View style={styles.roleContainer}>
            <Text style={styles.roleLabel}>Identity Verification Documents</Text>
            <View style={styles.docsGrid}>
              <View style={styles.docItem}>
                <Text style={styles.docLabel}>ID Front</Text>
                <TouchableOpacity onPress={() => pickDocImage('front')} style={styles.docImageContainer}>
                  {formData.identityDocs.front ? (
                    <Image source={{ uri: formData.identityDocs.front }} style={styles.docImage} />
                  ) : (
                    <MaterialIcons name="add-a-photo" size={32} color={colors.gray} />
                  )}
                </TouchableOpacity>
              </View>
              <View style={styles.docItem}>
                <Text style={styles.docLabel}>ID Back</Text>
                <TouchableOpacity onPress={() => pickDocImage('back')} style={styles.docImageContainer}>
                  {formData.identityDocs.back ? (
                    <Image source={{ uri: formData.identityDocs.back }} style={styles.docImage} />
                  ) : (
                    <MaterialIcons name="add-a-photo" size={32} color={colors.gray} />
                  )}
                </TouchableOpacity>
              </View>
              <View style={styles.docItem}>
                <Text style={styles.docLabel}>Residence</Text>
                <TouchableOpacity onPress={() => pickResidenceDoc()} style={styles.docImageContainer}>
                  {formData.residenceDoc ? (
                    <Image source={{ uri: formData.residenceDoc }} style={styles.docImage} />
                  ) : (
                    <MaterialIcons name="home" size={32} color={colors.gray} />
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {formData.role === 'runner' && (
            <View style={styles.vehicleContainer}>
              <Text style={styles.vehicleLabel}>Vehicle Type</Text>
              <View style={styles.vehicleOptions}>
                {['car', 'motorcycle', 'bicycle', 'walking', 'public_transport'].map((vehicle) => (
                  <TouchableOpacity
                    key={vehicle}
                    style={[
                      styles.vehicleOption,
                      formData.vehicleType === vehicle && styles.vehicleOptionSelected,
                    ]}
                    onPress={() => updateFormData('vehicleType', vehicle)}
                  >
                    <Text
                      style={[
                        styles.vehicleOptionText,
                        formData.vehicleType === vehicle && styles.vehicleOptionTextSelected,
                      ]}
                    >
                      {vehicle.replace('_', ' ').toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <Button
            title="Save Changes"
            onPress={handleSave}
            loading={saving}
            style={styles.saveButton}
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
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  avatarPickerContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarPicker: {
    width: 100,
    height: 100,
    borderRadius: 50,
    position: 'relative',
    marginBottom: 8,
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraIconContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: colors.primary,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.white,
  },
  avatarPickerLabel: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '500',
  },
  roleContainer: {
    marginTop: 16,
    marginBottom: 16,
  },
  roleLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  roleOptions: {
    flexDirection: 'row',
    gap: 8,
  },
  roleOption: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.gray,
    backgroundColor: colors.light,
  },
  docsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  docItem: {
    flex: 1,
    alignItems: 'center',
  },
  docLabel: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 4,
    fontWeight: '600',
  },
  docImageContainer: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: colors.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  docImage: {
    width: '100%',
    height: '100%',
  },
  roleOptionSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roleOptionText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.gray,
    marginTop: 4,
  },
  roleOptionTextSelected: {
    color: colors.white,
  },
  vehicleContainer: {
    marginTop: 16,
    marginBottom: 16,
  },
  vehicleLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  vehicleOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  vehicleOption: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.gray,
    backgroundColor: colors.light,
  },
  vehicleOptionSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  vehicleOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.gray,
  },
  vehicleOptionTextSelected: {
    color: colors.white,
  },
  saveButton: {
    marginTop: 8,
  },
  cancelButton: {
    marginTop: 12,
  },
});

export default EditUserScreen;
