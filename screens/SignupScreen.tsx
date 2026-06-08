import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Dimensions,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { ref, set } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { UserRole, User } from '../types';
import { colors, gradients } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';
import { checkBiometricSupport, enableBiometric } from '../utils/biometrics';

const { width } = Dimensions.get('window');

const SignupScreen: React.FC = ({ navigation }: any) => {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    phoneNumber: '',
    address: '',
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [biometricSupported, setBiometricSupported] = useState(false);

  React.useEffect(() => {
    const initBiometrics = async () => {
      const support = await checkBiometricSupport();
      setBiometricSupported(support.isSupported);
    };
    initBiometrics();
  }, []);

  const roles: { type: UserRole; title: string; description: string; iconName: keyof typeof MaterialIcons.glyphMap }[] = [
    {
      type: 'client',
      title: 'I Need Errands Run',
      description: 'Post errands and get them completed by verified runners',
      iconName: 'shopping-cart',
    },
    {
      type: 'runner',
      title: 'I Want to Run Errands',
      description: 'Complete errands and earn money helping others',
      iconName: 'directions-run',
    },
  ];

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!selectedRole) {
      newErrors.role = 'Please select a user role';
    }

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    } else {
      // Validate trusted email providers
      const trustedProviders = [
        'gmail.com',
        'yahoo.com',
        'outlook.com',
        'hotmail.com',
        'icloud.com',
        'protonmail.com',
        'aol.com',
        'live.com',
        'msn.com',
        'mail.com',
        'zoho.com',
        'yandex.com',
        'naver.com',
        'qq.com',
        '163.com',
        '126.com',
      ];
      const emailDomain = formData.email.toLowerCase().split('@')[1];
      if (!trustedProviders.includes(emailDomain)) {
        newErrors.email = 'Please use a trusted email provider (Gmail, Yahoo, Outlook, etc.)';
      }
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSignup = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );

      const userData: User = {
        uid: userCredential.user.uid,
        email: formData.email,
        fullName: formData.fullName,
        phoneNumber: formData.phoneNumber || undefined,
        address: formData.address || undefined,
        role: selectedRole!,
        status: 'pending',
        createdAt: new Date().toISOString(),
        isSuperAdmin: selectedRole === 'admin',
      };

      await set(ref(database, `users/${userCredential.user.uid}`), userData);

      if (biometricSupported) {
        Alert.alert(
          'Account Created!',
          `Your ${selectedRole} account has been created successfully. Would you like to use Face ID / Fingerprint for faster login next time?`,
          [
            { 
              text: 'No', 
              onPress: () => navigation.replace('Login')
            },
            { 
              text: 'Yes', 
              onPress: async () => {
                await enableBiometric(formData.email, formData.password);
                navigation.replace('Login');
              } 
            }
          ]
        );
      } else {
        Alert.alert(
          'Account Created!',
          `Your ${selectedRole} account has been created successfully. Please wait for verification.`,
          [
            {
              text: 'OK',
              onPress: () => navigation.replace('Login'),
            },
          ]
        );
      }
    } catch (error: any) {
      let errorMessage = 'An error occurred during signup';
      
      if (error.code === 'auth/email-already-in-use') {
        errorMessage = 'This email is already registered';
      } else if (error.code === 'auth/weak-password') {
        errorMessage = 'Password is too weak';
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = 'Invalid email address';
      }

      Alert.alert('Signup Error', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Image 
            source={require('../assets/icon.png')} 
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.title}>Join ErrandRunner</Text>
          <Text style={styles.subtitle}>Choose your role to get started</Text>
        </View>

        {/* Role Selection */}
        <View style={styles.roleSelection}>
          <Text style={styles.sectionTitle}>What's your role?</Text>
          {roles.map((role) => (
            <TouchableOpacity
              key={role.type}
              style={[
                styles.roleCard,
                selectedRole === role.type && styles.roleCardSelected,
              ]}
              onPress={() => setSelectedRole(role.type)}
            >
              <View style={styles.roleContent}>
                <View style={[styles.roleIcon, { backgroundColor: colors[role.type === 'admin' ? 'danger' : role.type === 'runner' ? 'success' : 'primary'] }]} >
                  <MaterialIcons name={role.iconName} size={32} color={colors.white} />
                </View>
                <View style={styles.roleText}>
                  <Text style={styles.roleTitle}>{role.title}</Text>
                  <Text style={styles.roleDescription}>{role.description}</Text>
                </View>
              </View>
              {selectedRole === role.type && (
                <View style={styles.checkmark}>
                  <MaterialIcons name="check" size={16} color={colors.white} />
                </View>
              )}
            </TouchableOpacity>
          ))}
          {errors.role && <Text style={styles.errorText}>{errors.role}</Text>}
        </View>

        {/* Registration Form */}
        {selectedRole && (
          <View style={styles.form}>
            <Text style={styles.sectionTitle}>Create your account</Text>
            
            <Input
              label="Full Name *"
              value={formData.fullName}
              onChangeText={(value) => updateFormData('fullName', value)}
              placeholder="Enter your full name"
              error={errors.fullName}
            />

            <Input
              label="Email Address *"
              value={formData.email}
              onChangeText={(value) => updateFormData('email', value)}
              placeholder="Enter your email"
              keyboardType="email-address"
              autoCapitalize="none"
              error={errors.email}
            />

            <Input
              label="Password *"
              value={formData.password}
              onChangeText={(value) => updateFormData('password', value)}
              placeholder="Enter your password"
              secureTextEntry
              error={errors.password}
            />

            <Input
              label="Confirm Password *"
              value={formData.confirmPassword}
              onChangeText={(value) => updateFormData('confirmPassword', value)}
              placeholder="Confirm your password"
              secureTextEntry
              error={errors.confirmPassword}
            />

            <Input
              label="Phone Number"
              value={formData.phoneNumber}
              onChangeText={(value) => updateFormData('phoneNumber', value)}
              placeholder="Enter your phone number"
              keyboardType="phone-pad"
            />

            <Input
              label="Address"
              value={formData.address}
              onChangeText={(value) => updateFormData('address', value)}
              placeholder="Enter your address"
              multiline
              numberOfLines={3}
            />

            <Button
              title="Create Account"
              onPress={handleSignup}
              loading={loading}
              style={styles.signupButton}
            />
          </View>
        )}

        <View style={styles.loginPrompt}>
          <Text style={styles.loginText}>Already have an account?</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={styles.loginLink}>Sign In</Text>
          </TouchableOpacity>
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
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 30,
  },
  logo: {
    width: 80,
    height: 80,
    marginBottom: 16,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: colors.dark,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.gray,
    textAlign: 'center',
  },
  roleSelection: {
    marginBottom: 30,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
    paddingHorizontal: 20,
  },
  roleCard: {
    backgroundColor: colors.white,
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 20,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  roleCardSelected: {
    borderColor: colors.primary,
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
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 4,
  },
  roleDescription: {
    fontSize: 14,
    color: colors.gray,
    lineHeight: 20,
  },
  checkmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    paddingHorizontal: 20,
    marginBottom: 30,
  },
  signupButton: {
    marginTop: 10,
  },
  loginPrompt: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 30,
  },
  loginText: {
    fontSize: 16,
    color: colors.gray,
    marginRight: 8,
  },
  loginLink: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: '600',
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    marginTop: 8,
    paddingHorizontal: 20,
  },
});

export default SignupScreen;
