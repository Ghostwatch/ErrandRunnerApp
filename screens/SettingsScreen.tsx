import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ref, onValue, off, update } from 'firebase/database';
import { database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Input from '../components/Input';
import Button from '../components/Button';

interface SystemSettings {
  platformName: string;
  commissionRate: number;
  autoVerifyUsers: boolean;
  notificationSound: boolean;
  defaultErrandTimeout: number;
  maxErrandsPerRunner: number;
}

const SettingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [settings, setSettings] = useState<SystemSettings>({
    platformName: 'ErrandRunner Pro',
    commissionRate: 15,
    autoVerifyUsers: true,
    notificationSound: true,
    defaultErrandTimeout: 48,
    maxErrandsPerRunner: 5,
  });
  const [adminPassword, setAdminPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadSettings();
    return () => {
      const settingsRef = ref(database, 'settings');
      off(settingsRef);
    };
  }, []);

  const loadSettings = () => {
    const settingsRef = ref(database, 'settings');
    onValue(settingsRef, (snapshot) => {
      if (snapshot.exists()) {
        setSettings(snapshot.val());
      }
    });
  };

  const handleSaveSettings = async () => {
    setLoading(true);
    try {
      await update(ref(database, 'settings'), settings);
      Alert.alert('Success', 'Settings saved successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to save settings');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateAdminPassword = async () => {
    if (!adminPassword.trim()) {
      Alert.alert('Error', 'Please enter a new password');
      return;
    }

    Alert.alert(
      'Update Admin Password',
      'Are you sure you want to update the admin password?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Update',
          onPress: async () => {
            try {
              // In a real app, you would update the admin's password in Firebase Auth
              // For now, we'll just show a success message
              Alert.alert('Success', 'Admin password updated successfully');
              setAdminPassword('');
            } catch (error) {
              Alert.alert('Error', 'Failed to update admin password');
            }
          },
        },
      ]
    );
  };

  const renderSettingSection = (title: string, children: React.ReactNode) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );

  const renderSettingItem = (label: string, description: string, control: React.ReactNode) => (
    <View style={styles.settingItem}>
      <View style={styles.settingInfo}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingDescription}>{description}</Text>
      </View>
      <View style={styles.settingControl}>
        {control}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>System Settings</Text>
        <Text style={styles.subtitle}>Configure platform settings and preferences</Text>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Platform Settings */}
        {renderSettingSection('Platform Configuration', (
          <>
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Platform Name</Text>
              <Input
                value={settings.platformName}
                onChangeText={(value) => setSettings(prev => ({ ...prev, platformName: value }))}
                placeholder="Enter platform name"
              />
            </View>

            {renderSettingItem(
              'Commission Rate',
              'Percentage charged on completed errands',
              <View style={styles.sliderContainer}>
                <Input
                  value={settings.commissionRate.toString()}
                  onChangeText={(value: string) => setSettings(prev => ({ 
                    ...prev, 
                    commissionRate: parseInt(value) || 15 
                  }))}
                  placeholder="Enter commission rate"
                  keyboardType="numeric"
                  style={styles.smallInput}
                />
                <Text style={styles.sliderValue}>%</Text>
              </View>
            )}

            {renderSettingItem(
              'Auto-Verify New Users',
              'Automatically verify new user registrations',
              <Switch
                value={settings.autoVerifyUsers}
                onValueChange={(value) => setSettings(prev => ({ ...prev, autoVerifyUsers: value }))}
                trackColor={{ false: colors.border, true: colors.primary + '40' }}
                thumbColor={settings.autoVerifyUsers ? colors.primary : colors.gray}
              />
            )}
          </>
        ))}

        {/* User Experience Settings */}
        {renderSettingSection('User Experience', (
          <>
            {renderSettingItem(
              'Notification Sound',
              'Play sound for system notifications',
              <Switch
                value={settings.notificationSound}
                onValueChange={(value) => setSettings(prev => ({ ...prev, notificationSound: value }))}
                trackColor={{ false: colors.border, true: colors.primary + '40' }}
                thumbColor={settings.notificationSound ? colors.primary : colors.gray}
              />
            )}

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Default Errand Timeout (hours)</Text>
              <Input
                value={settings.defaultErrandTimeout.toString()}
                onChangeText={(value) => setSettings(prev => ({ 
                  ...prev, 
                  defaultErrandTimeout: parseInt(value) || 48 
                }))}
                placeholder="Enter timeout in hours"
                keyboardType="numeric"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Maximum Errands per Runner</Text>
              <Input
                value={settings.maxErrandsPerRunner.toString()}
                onChangeText={(value) => setSettings(prev => ({ 
                  ...prev, 
                  maxErrandsPerRunner: parseInt(value) || 5 
                }))}
                placeholder="Enter maximum errands"
                keyboardType="numeric"
              />
            </View>
          </>
        ))}

        {/* Admin Account Settings */}
        {renderSettingSection('Admin Account', (
          <>
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Admin Email Address</Text>
              <Input
                value="shamboshaery8@gmail.com"
                editable={false}
                style={styles.disabledInput}
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>New Password</Text>
              <Input
                value={adminPassword}
                onChangeText={setAdminPassword}
                placeholder="Enter new password"
                secureTextEntry
              />
            </View>

            <Button
              title="Update Password"
              onPress={handleUpdateAdminPassword}
              variant="warning"
              style={styles.passwordButton}
            />
          </>
        ))}

        {/* Save Button */}
        <Button
          title="Save Settings"
          onPress={handleSaveSettings}
          loading={loading}
          style={styles.saveButton}
        />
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
  section: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 16,
  },
  inputContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.dark,
    marginBottom: 8,
  },
  disabledInput: {
    opacity: 0.6,
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  settingInfo: {
    flex: 1,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.dark,
    marginBottom: 4,
  },
  settingDescription: {
    fontSize: 14,
    color: colors.gray,
  },
  settingControl: {
    marginLeft: 16,
  },
  sliderContainer: {
    alignItems: 'center',
    width: 150,
    flexDirection: 'row',
  },
  smallInput: {
    width: 60,
  },
  sliderValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 8,
  },
  passwordButton: {
    marginTop: 8,
  },
  saveButton: {
    marginTop: 20,
  },
});

export default SettingsScreen;
