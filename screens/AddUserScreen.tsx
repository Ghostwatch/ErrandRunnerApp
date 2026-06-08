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
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { ref, set } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { UserRole, User } from '../types';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';

const AddUserScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    phoneNumber: '',
    address: '',
    role: '' as UserRole | '',
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const roles: UserRole[] = ['client', 'runner', 'admin'];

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

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    if (!formData.role) {
      newErrors.role = 'User role is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleCreateUser = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      // Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );

      // Update display name
      await updateProfile(userCredential.user, {
        displayName: formData.fullName,
      });

      // Create user record in database
      const userData: User = {
        uid: userCredential.user.uid,
        email: formData.email,
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber || undefined,
        address: formData.address || undefined,
        role: formData.role as UserRole,
        status: 'verified', // Admin-created users start as verified
        createdAt: new Date().toISOString(),
        isSuperAdmin: formData.role === 'admin',
      };

      await set(ref(database, `users/${userCredential.user.uid}`), userData);

      Alert.alert(
        'Success!',
        `User account for ${formData.fullName} has been created successfully.`,
        [
          {
            text: 'OK',
            onPress: () => navigation.goBack(),
          },
        ]
      );

      // Reset form
      setFormData({
        fullName: '',
        email: '',
        password: '',
        confirmPassword: '',
        phoneNumber: '',
        address: '',
        role: '',
      });
    } catch (error: any) {
      let errorMessage = 'An error occurred while creating the user';
      
      if (error.code === 'auth/email-already-in-use') {
        errorMessage = 'This email is already registered';
      } else if (error.code === 'auth/weak-password') {
        errorMessage = 'Password is too weak';
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = 'Invalid email address';
      }

      Alert.alert('Error', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const renderRoleOption = (role: UserRole) => {
    const roleInfo: Record<UserRole, { title: string; description: string; iconName: keyof typeof MaterialIcons.glyphMap }> = {
      client: { title: 'Client', description: 'Posts errands for runners to complete', iconName: 'assignment' },
      runner: { title: 'Runner', description: 'Completes errands and earns money', iconName: 'directions-run' },
      admin: { title: 'Admin', description: 'Manages platform and users', iconName: 'admin-panel-settings' },
    };

    return (
      <TouchableOpacity
        key={role}
        style={[
          styles.roleOption,
          formData.role === role && styles.roleOptionSelected,
        ]}
        onPress={() => setFormData(prev => ({ ...prev, role }))}
      >
        <View style={styles.roleContent}>
          <View style={[styles.roleIcon, { backgroundColor: colors[role === 'admin' ? 'danger' : role === 'runner' ? 'success' : 'primary'] }]} >
            <MaterialIcons name={roleInfo[role].iconName} size={32} color={colors.white} />
          </View>
          <View style={styles.roleText}>
            <Text style={styles.roleTitle}>{roleInfo[role].title}</Text>
            <Text style={styles.roleDescription}>{roleInfo[role].description}</Text>
          </View>
        </View>
        {formData.role === role && (
          <View style={styles.checkmark}>
            <MaterialIcons name="check" size={16} color={colors.white} />
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Add New User</Text>
        <Text style={styles.subtitle}>Create a new user account</Text>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.form}>
          <Text style={styles.sectionTitle}>User Information</Text>
          
          <Input
            label="Full Name *"
            value={formData.fullName}
            onChangeText={(value) => updateFormData('fullName', value)}
            placeholder="Enter full name"
            error={errors.fullName}
          />

          <Input
            label="Email Address *"
            value={formData.email}
            onChangeText={(value) => updateFormData('email', value)}
            placeholder="Enter email address"
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />

          <Input
            label="Password *"
            value={formData.password}
            onChangeText={(value) => updateFormData('password', value)}
            placeholder="Enter password"
            secureTextEntry
            error={errors.password}
          />

          <Input
            label="Confirm Password *"
            value={formData.confirmPassword}
            onChangeText={(value) => updateFormData('confirmPassword', value)}
            placeholder="Confirm password"
            secureTextEntry
            error={errors.confirmPassword}
          />

          <Input
            label="Phone Number"
            value={formData.phoneNumber}
            onChangeText={(value) => updateFormData('phoneNumber', value)}
            placeholder="Enter phone number"
            keyboardType="phone-pad"
          />

          <Input
            label="Address"
            value={formData.address}
            onChangeText={(value) => updateFormData('address', value)}
            placeholder="Enter address"
            multiline
            numberOfLines={3}
          />

          <Text style={styles.sectionTitle}>User Role *</Text>
          <View style={styles.rolesContainer}>
            {roles.map(renderRoleOption)}
          </View>
          {errors.role && <Text style={styles.errorText}>{errors.role}</Text>}

          <View style={styles.actions}>
            <Button
              title="Create User"
              onPress={handleCreateUser}
              loading={loading}
              style={styles.createButton}
            />
            <Button
              title="Cancel"
              onPress={() => navigation.goBack()}
              variant="outline"
              style={styles.cancelButton}
            />
          </View>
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
  content: {
    flex: 1,
    padding: 20,
  },
  form: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
    marginTop: 8,
  },
  rolesContainer: {
    marginBottom: 16,
  },
  roleOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  roleOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: `${colors.primary}10`,
  },
  roleContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roleIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  roleText: {
    flex: 1,
  },
  roleTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  roleDescription: {
    fontSize: 14,
    color: colors.gray,
  },
  checkmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmarkText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  actions: {
    marginTop: 24,
    gap: 12,
  },
  createButton: {
    // Primary button style (default)
  },
  cancelButton: {
    // Outline button style
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    marginTop: 8,
  },
});

export default AddUserScreen;
