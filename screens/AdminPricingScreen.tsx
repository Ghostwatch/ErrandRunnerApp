import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, set, update, push } from 'firebase/database';
import { database, auth } from '../firebaseConfig';
import { colors } from '../constants/colors';
import { PricingConfig } from '../types';
import Button from '../components/Button';

const AdminPricingScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [config, setConfig] = useState<PricingConfig>({
    baseTaxiFee: 26,
    perKmRate: 5,
    runnerServiceFeePercent: 7,
    systemServiceFeePercent: 5,
    enabled: true,
  });
  const [categories, setCategories] = useState<{ id: string; name: string; label: string }[]>([]);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const [appConfig, setAppConfig] = useState({
    latestVersion: '1.0.0',
    minRequiredVersion: '1.0.0',
    downloadUrl: '',
    message: '',
  });

  useEffect(() => {
    const pricingRef = ref(database, 'settings/pricing');
    const unsubscribePricing = onValue(pricingRef, (snapshot) => {
      if (snapshot.exists()) {
        setConfig(snapshot.val());
      }
    });

    const categoriesRef = ref(database, 'settings/categories');
    const unsubscribeCategories = onValue(categoriesRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const catList = Object.entries(data).map(([id, cat]: [string, any]) => ({
          id,
          ...cat,
        }));
        setCategories(catList);
      } else {
        // Initial categories if none exist
        const initialCats = [
          { name: 'grocery', label: 'Grocery Shopping' },
          { name: 'delivery', label: 'Package Delivery' },
          { name: 'cleaning', label: 'Cleaning' },
          { name: 'pet', label: 'Pet Care' },
          { name: 'other', label: 'Other' },
        ];
        initialCats.forEach(cat => {
          const categoriesRef = ref(database, 'settings/categories');
          const newRef = push(categoriesRef);
          set(newRef, cat);
        });
      }
    });

    const appConfigRef = ref(database, 'settings/appConfig');
    const unsubscribeAppConfig = onValue(appConfigRef, (snapshot) => {
      if (snapshot.exists()) {
        setAppConfig(snapshot.val());
      }
    });

    return () => {
      unsubscribePricing();
      unsubscribeCategories();
      unsubscribeAppConfig();
    };
  }, []);

  const handleSaveAppConfig = async () => {
    try {
      await update(ref(database, 'settings/appConfig'), appConfig);
      Alert.alert('Success', 'App configuration updated');
    } catch (error) {
      Alert.alert('Error', 'Failed to update app configuration');
    }
  };

  const handleAddCategory = async () => {
    if (!newCategoryLabel.trim()) return;
    
    try {
      const name = newCategoryLabel.trim().toLowerCase().replace(/\s+/g, '_');
      const newRef = push(ref(database, 'settings/categories'));
      await set(newRef, {
        name,
        label: newCategoryLabel.trim(),
      });
      setNewCategoryLabel('');
      Alert.alert('Success', 'Category added.');
    } catch (error) {
      Alert.alert('Error', 'Failed to add category.');
    }
  };

  const handleRemoveCategory = async (id: string) => {
    try {
      await set(ref(database, `settings/categories/${id}`), null);
      Alert.alert('Success', 'Category removed.');
    } catch (error) {
      Alert.alert('Error', 'Failed to remove category.');
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const pricingRef = ref(database, 'settings/pricing');
      await update(pricingRef, {
        ...config,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.currentUser?.uid,
      });
      Alert.alert('Success', 'Pricing configuration updated successfully.');
      setHasChanges(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to update pricing configuration.');
    } finally {
      setLoading(false);
    }
  };

  const updateConfig = (key: keyof PricingConfig, value: any) => {
    setConfig(prev => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const renderInput = (label: string, key: keyof PricingConfig, suffix: string = '') => (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={config[key].toString()}
          onChangeText={(text) => updateConfig(key, parseFloat(text) || 0)}
          keyboardType="numeric"
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Pricing Configuration</Text>
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Global Fees</Text>
            <Switch
              value={config.enabled}
              onValueChange={(val) => updateConfig('enabled', val)}
              trackColor={{ false: colors.gray, true: colors.primary }}
            />
          </View>
          <Text style={styles.sectionDescription}>
            These fees are applied globally to all new errands. Changes will not affect existing errands.
          </Text>

          {renderInput('Base Taxi Fee (Round Trip)', 'baseTaxiFee', 'N$')}
          {renderInput('Rate per Kilometer', 'perKmRate', 'N$/km')}
          {renderInput('Runner Service Fee', 'runnerServiceFeePercent', '%')}
          {renderInput('System Service Fee', 'systemServiceFeePercent', '%')}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Errand Categories</Text>
          <Text style={styles.sectionDescription}>
            Manage the categories available for users when posting errands.
          </Text>

          <View style={styles.addCategoryRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              value={newCategoryLabel}
              onChangeText={setNewCategoryLabel}
              placeholder="New category name..."
            />
            <TouchableOpacity 
              style={styles.addButton}
              onPress={handleAddCategory}
            >
              <MaterialIcons name="add" size={24} color={colors.white} />
            </TouchableOpacity>
          </View>

          <View style={styles.categoryList}>
            {categories.map((cat) => (
              <View key={cat.id} style={styles.categoryItem}>
                <Text style={styles.categoryLabel}>{cat.label}</Text>
                <TouchableOpacity onPress={() => handleRemoveCategory(cat.id)}>
                  <MaterialIcons name="delete" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App Management</Text>
          <Text style={styles.sectionDescription}>
            Manage app versions and update alerts for all users.
          </Text>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Latest Version</Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.input}
                value={appConfig.latestVersion}
                onChangeText={(v) => setAppConfig(prev => ({ ...prev, latestVersion: v }))}
                placeholder="e.g. 1.0.1"
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Minimum Required Version</Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.input}
                value={appConfig.minRequiredVersion}
                onChangeText={(v) => setAppConfig(prev => ({ ...prev, minRequiredVersion: v }))}
                placeholder="e.g. 1.0.0"
              />
            </View>
            <Text style={styles.helperText}>Users below this version will be forced to update.</Text>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Download Link</Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.input}
                value={appConfig.downloadUrl}
                onChangeText={(v) => setAppConfig(prev => ({ ...prev, downloadUrl: v }))}
                placeholder="https://..."
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Update Message</Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={[styles.input, { height: 80 }]}
                value={appConfig.message}
                onChangeText={(v) => setAppConfig(prev => ({ ...prev, message: v }))}
                placeholder="Message to show in the update alert..."
                multiline
              />
            </View>
          </View>

          <Button
            title="Update App Config"
            onPress={handleSaveAppConfig}
            style={{ marginTop: 10 }}
          />
        </View>

        <View style={styles.previewBox}>
          <Text style={styles.previewTitle}>Cost Breakdown Example</Text>
          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Errand Base Cost</Text>
            <Text style={styles.previewValue}>N$ 20.00</Text>
          </View>
          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Taxi Fee</Text>
            <Text style={styles.previewValue}>N$ {config.baseTaxiFee.toFixed(2)}</Text>
          </View>
          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Runner Fee ({config.runnerServiceFeePercent}%)</Text>
            <Text style={styles.previewValue}>N$ {((20 + config.baseTaxiFee) * (config.runnerServiceFeePercent / 100)).toFixed(2)}</Text>
          </View>
          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>System Fee ({config.systemServiceFeePercent}%)</Text>
            <Text style={styles.previewValue}>N$ {((20 + config.baseTaxiFee) * (config.systemServiceFeePercent / 100)).toFixed(2)}</Text>
          </View>
          <View style={[styles.previewRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total Estimated</Text>
            <Text style={styles.totalValue}>
              N$ {(
                20 + 
                config.baseTaxiFee + 
                ((20 + config.baseTaxiFee) * (config.runnerServiceFeePercent / 100)) + 
                ((20 + config.baseTaxiFee) * (config.systemServiceFeePercent / 100))
              ).toFixed(2)}
            </Text>
          </View>
        </View>

        {hasChanges && (
          <Button
            title={loading ? "Saving..." : "Save Configuration"}
            onPress={handleSave}
            disabled={loading}
            style={styles.saveButton}
          />
        )}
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
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {
    marginRight: 15,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    backgroundColor: colors.white,
    padding: 20,
    borderRadius: 15,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  sectionDescription: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 20,
  },
  addCategoryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
    alignItems: 'center',
  },
  addButton: {
    backgroundColor: colors.primary,
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryList: {
    gap: 10,
  },
  categoryItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    backgroundColor: colors.background,
    borderRadius: 10,
  },
  categoryLabel: {
     fontSize: 14,
     color: colors.text,
     fontWeight: '500',
   },
   inputGroup: {
     marginBottom: 20,
   },
  label: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 8,
  },
  helperText: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 4,
    fontStyle: 'italic',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 15,
  },
  input: {
    flex: 1,
    height: 48,
    fontSize: 16,
    color: colors.text,
    fontWeight: '500',
  },
  suffix: {
    fontSize: 16,
    color: colors.gray,
    marginLeft: 10,
  },
  previewBox: {
    backgroundColor: colors.primary + '10',
    padding: 20,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.primary + '30',
    marginBottom: 30,
  },
  previewTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.primary,
    marginBottom: 15,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  previewLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  previewValue: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '500',
  },
  totalRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.primary + '30',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primary,
  },
  saveButton: {
    marginBottom: 40,
  },
});

export default AdminPricingScreen;
