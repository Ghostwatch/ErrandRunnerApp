import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Alert, Platform } from 'react-native';

const BIOMETRIC_ENABLED_KEY = 'biometric_enabled';
const USER_CREDENTIALS_KEY = 'user_credentials';

export const checkBiometricSupport = async () => {
  if (Platform.OS === 'web') {
    return {
      hasHardware: false,
      isEnrolled: false,
      supportedTypes: [],
      isSupported: false
    };
  }

  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();
  const supportedTypes = await LocalAuthentication.supportedAuthenticationTypesAsync();
  
  return {
    hasHardware,
    isEnrolled,
    supportedTypes,
    isSupported: hasHardware && isEnrolled
  };
};

export const enableBiometric = async (email: string, password: string) => {
  if (Platform.OS === 'web') return false;
  try {
    await SecureStore.setItemAsync(USER_CREDENTIALS_KEY, JSON.stringify({ email, password }));
    await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'true');
    return true;
  } catch (error) {
    console.error('Error enabling biometric:', error);
    return false;
  }
};

export const disableBiometric = async () => {
  if (Platform.OS === 'web') return false;
  try {
    await SecureStore.deleteItemAsync(USER_CREDENTIALS_KEY);
    await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'false');
    return true;
  } catch (error) {
    console.error('Error disabling biometric:', error);
    return false;
  }
};

export const isBiometricEnabled = async () => {
  if (Platform.OS === 'web') return false;
  const enabled = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
  return enabled === 'true';
};

export const authenticateWithBiometric = async () => {
  if (Platform.OS === 'web') return null;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Login with Biometrics',
      fallbackLabel: 'Use Password',
      disableDeviceFallback: false,
    });

    if (result.success) {
      const credentialsStr = await SecureStore.getItemAsync(USER_CREDENTIALS_KEY);
      if (credentialsStr) {
        return JSON.parse(credentialsStr);
      }
    }
    return null;
  } catch (error) {
    console.error('Biometric authentication error:', error);
    return null;
  }
};
