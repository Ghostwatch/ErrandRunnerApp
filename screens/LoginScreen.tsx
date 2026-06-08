import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Image,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';
import { 
  checkBiometricSupport, 
  authenticateWithBiometric, 
  isBiometricEnabled,
  enableBiometric 
} from '../utils/biometrics';

const LoginScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);

  React.useEffect(() => {
    const initBiometrics = async () => {
      const support = await checkBiometricSupport();
      setBiometricSupported(support.isSupported);
      const enabled = await isBiometricEnabled();
      setBiometricEnabled(enabled);

      if (support.isSupported && enabled) {
        handleBiometricLogin();
      }
    };
    initBiometrics();
  }, []);

  const handleBiometricLogin = async () => {
    const credentials = await authenticateWithBiometric();
    if (credentials) {
      setFormData({
        email: credentials.email,
        password: credentials.password,
      });
      // Automatically login
      setLoading(true);
      try {
        await signInWithEmailAndPassword(auth, credentials.email, credentials.password);
      } catch (error: any) {
        Alert.alert('Login Error', 'Biometric login failed. Please enter your password.');
      } finally {
        setLoading(false);
      }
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

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleForgotPassword = async () => {
    if (!formData.email.trim()) {
      Alert.alert('Email Required', 'Please enter your email address to reset your password');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address');
      return;
    }

    try {
      await sendPasswordResetEmail(auth, formData.email);
      Alert.alert(
        'Password Reset Email Sent',
        'Check your email for instructions to reset your password',
        [{ text: 'OK' }]
      );
    } catch (error: any) {
      let errorMessage = 'An error occurred while sending the reset email';
      
      if (error.code === 'auth/user-not-found') {
        errorMessage = 'No account found with this email';
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = 'Invalid email address';
      } else if (error.code === 'auth/too-many-requests') {
        errorMessage = 'Too many requests. Please try again later';
      }

      Alert.alert('Error', errorMessage);
    }
  };

  const handleLogin = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, formData.email, formData.password);
      
      if (biometricSupported && !biometricEnabled) {
        Alert.alert(
          'Enable Biometrics',
          'Would you like to use Face ID / Fingerprint for faster login next time?',
          [
            { text: 'No', style: 'cancel' },
            { 
              text: 'Yes', 
              onPress: async () => {
                await enableBiometric(formData.email, formData.password);
              } 
            }
          ]
        );
      }
      // Navigation will be handled by the auth state listener in App.tsx
    } catch (error: any) {
      console.error('Login Error details:', error);
      let errorMessage = 'An error occurred during login';
      
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        errorMessage = 'Invalid email or password';
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = 'Invalid email address format';
      } else if (error.code === 'auth/user-disabled') {
        errorMessage = 'Your account has been disabled';
      } else if (error.code === 'auth/too-many-requests') {
        errorMessage = 'Too many failed attempts. Please try again later';
      } else if (error.message && error.message.includes('400')) {
        errorMessage = 'Server error (400). Please check your credentials or network.';
      }

      Alert.alert('Login Error', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.content}>
            {/* Header with gradient background */}
            <View style={styles.header}>
              <View style={styles.iconContainer}>
                <MaterialIcons name="directions-run" size={56} color={colors.white} />
              </View>
              <Text style={styles.title}>ErrandRun</Text>
              <Text style={styles.subtitle}>Get errands done, earn money</Text>
            </View>

            {/* Form Card */}
            <View style={styles.formCard}>
              <Text style={styles.formTitle}>Welcome Back</Text>
              <Text style={styles.formSubtitle}>Sign in to continue</Text>

              <View style={styles.form}>
                <Input
                  label="Email Address"
                  value={formData.email}
                  onChangeText={(value) => updateFormData('email', value)}
                  placeholder="Enter your email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  error={errors.email}
                />

                <Input
                  label="Password"
                  value={formData.password}
                  onChangeText={(value) => updateFormData('password', value)}
                  placeholder="Enter your password"
                  secureTextEntry
                  error={errors.password}
                />

                <Button
                  title="Sign In"
                  onPress={handleLogin}
                  loading={loading}
                  style={styles.loginButton}
                />

                {biometricSupported && (
                  <TouchableOpacity 
                    style={styles.biometricButton} 
                    onPress={handleBiometricLogin}
                  >
                    <MaterialIcons name="fingerprint" size={40} color={colors.primary} />
                    <Text style={styles.biometricText}>Use Biometrics</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity style={styles.forgotPassword} onPress={handleForgotPassword}>
                  <Text style={styles.forgotPasswordText}>Forgot your password?</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Sign Up Prompt */}
            <View style={styles.signupPrompt}>
              <Text style={styles.signupText}>Don't have an account?</Text>
              <TouchableOpacity onPress={() => navigation.navigate('Signup')}>
                <Text style={styles.signupLink}>Sign Up</Text>
              </TouchableOpacity>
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
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 40,
    gap: 0,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowColor: colors.primary,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
      },
      android: {
        elevation: 8,
      },
      web: {
        boxShadow: `0px 8px 12px ${colors.primary}4D`,
      }
    }),
  },
  title: {
    fontSize: 36,
    fontWeight: '800',
    color: colors.dark,
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 16,
    color: colors.gray,
    textAlign: 'center',
  },
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 24,
    marginBottom: 24,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: {
        elevation: 5,
      },
      web: {
        boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.08)',
      }
    }),
  },
  formTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 4,
  },
  formSubtitle: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 24,
    lineHeight: 20,
  },
  form: {
    marginBottom: 0,
  },
  loginButton: {
    marginTop: 10,
  },
  biometricButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    gap: 10,
  },
  biometricText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  forgotPassword: {
    alignItems: 'center',
    marginTop: 16,
  },
  forgotPasswordText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '600',
  },
  signupPrompt: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  signupText: {
    fontSize: 16,
    color: colors.gray,
    marginRight: 8,
  },
  signupLink: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: '700',
  },
});

export default LoginScreen;
