import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, get } from 'firebase/database';
import { database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import Button from '../components/Button';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';

const ReportsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [loading, setLoading] = useState(false);

  const fetchData = async (path: string) => {
    const snapshot = await get(ref(database, path));
    return snapshot.exists() ? snapshot.val() : {};
  };

  const downloadJSON = async (data: any, fileName: string) => {
    try {
      const jsonString = JSON.stringify(data, null, 2);
      const fileUri = `${FileSystem.documentDirectory}${fileName}.json`;
      await FileSystem.writeAsStringAsync(fileUri, jsonString);
      await Sharing.shareAsync(fileUri);
    } catch (error) {
      Alert.alert('Error', 'Failed to generate JSON report');
    }
  };

  const downloadCSV = async (data: any[], fileName: string) => {
    try {
      if (data.length === 0) {
        Alert.alert('Info', 'No data available to export');
        return;
      }

      const headers = Object.keys(data[0]);
      const rows = data.map(obj => 
        headers.map(header => {
          let val = obj[header];
          if (typeof val === 'object') val = JSON.stringify(val).replace(/"/g, '""');
          return `"${val}"`;
        }).join(',')
      );
      
      const csvString = [headers.join(','), ...rows].join('\n');
      const fileUri = `${FileSystem.documentDirectory}${fileName}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csvString);
      await Sharing.shareAsync(fileUri);
    } catch (error) {
      Alert.alert('Error', 'Failed to generate CSV report');
    }
  };

  const downloadPDF = async (title: string, data: any[], fileName: string) => {
    try {
      if (data.length === 0) {
        Alert.alert('Info', 'No data available to export');
        return;
      }

      const headers = Object.keys(data[0]);
      const html = `
        <html>
          <head>
            <style>
              table { width: 100%; border-collapse: collapse; }
              th, td { border: 1px solid #ccc; padding: 8px; text-align: left; font-size: 10px; }
              th { background-color: #eee; }
              h1 { color: #2196F3; }
            </style>
          </head>
          <body>
            <h1>${title}</h1>
            <p>Generated on: ${new Date().toLocaleString()}</p>
            <table>
              <thead>
                <tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${data.map(row => `
                  <tr>${headers.map(h => `<td>${typeof row[h] === 'object' ? '...' : row[h]}</td>`).join('')}</tr>
                `).join('')}
              </tbody>
            </table>
          </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri);
    } catch (error) {
      Alert.alert('Error', 'Failed to generate PDF report');
    }
  };

  const handleGenerateReport = async (type: 'users' | 'errands' | 'activity' | 'finance', format: 'json' | 'excel' | 'pdf') => {
    setLoading(true);
    try {
      let data: any;
      let title = '';
      
      switch (type) {
        case 'users':
          data = await fetchData('users');
          data = Object.entries(data).map(([uid, val]: any) => ({ uid, ...val }));
          title = 'User Report';
          break;
        case 'errands':
          data = await fetchData('errands');
          data = Object.entries(data).map(([id, val]: any) => ({ id, ...val }));
          title = 'Errands Report';
          break;
        case 'activity':
          data = await fetchData('activity');
          data = Object.entries(data).map(([id, val]: any) => ({ id, ...val }));
          title = 'Activity Report';
          break;
        case 'finance':
          data = await fetchData('wallet_transactions');
          data = Object.entries(data).map(([id, val]: any) => ({ id, ...val }));
          title = 'Financial Transactions Report';
          break;
      }

      const fileName = `${type}_report_${Date.now()}`;

      if (format === 'json') {
        await downloadJSON(data, fileName);
      } else if (format === 'excel') {
        await downloadCSV(data, fileName);
      } else {
        await downloadPDF(title, data, fileName);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const renderReportCard = (title: string, type: 'users' | 'errands' | 'activity' | 'finance', icon: keyof typeof MaterialIcons.glyphMap) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <MaterialIcons name={icon} size={28} color={colors.primary} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      <View style={styles.buttonRow}>
        <TouchableOpacity style={styles.formatBtn} onPress={() => handleGenerateReport(type, 'json')}>
          <MaterialIcons name="code" size={16} color={colors.info} />
          <Text style={styles.formatText}>JSON</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.formatBtn} onPress={() => handleGenerateReport(type, 'excel')}>
          <MaterialIcons name="table-view" size={16} color={colors.success} />
          <Text style={styles.formatText}>EXCEL</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.formatBtn} onPress={() => handleGenerateReport(type, 'pdf')}>
          <MaterialIcons name="picture-as-pdf" size={16} color={colors.danger} />
          <Text style={styles.formatText}>PDF</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Data & Reports</Text>
      </View>

      <ScrollView style={styles.content}>
        <Text style={styles.sectionTitle}>Export System Data</Text>
        <Text style={styles.sectionDesc}>Download comprehensive reports of all data stored in the platform.</Text>

        {loading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
        ) : (
          <View style={styles.reportsGrid}>
            {renderReportCard('Users Data', 'users', 'people')}
            {renderReportCard('Errands Data', 'errands', 'assignment')}
            {renderReportCard('Activity Logs', 'activity', 'history')}
            {renderReportCard('Financial Data', 'finance', 'account-balance-wallet')}
          </View>
        )}

        <View style={styles.infoBox}>
          <MaterialIcons name="info-outline" size={20} color={colors.gray} />
          <Text style={styles.infoText}>
            Reports include sensitive user information. Please handle these files securely according to data protection regulations.
          </Text>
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
    padding: 20,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  sectionDesc: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 24,
  },
  reportsGrid: {
    gap: 16,
  },
  card: {
    backgroundColor: colors.white,
    padding: 20,
    borderRadius: 15,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginLeft: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  formatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formatText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    marginLeft: 6,
  },
  infoBox: {
    flexDirection: 'row',
    marginTop: 30,
    padding: 15,
    backgroundColor: 'rgba(0,0,0,0.03)',
    borderRadius: 12,
    alignItems: 'center',
  },
  infoText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 12,
    color: colors.gray,
    lineHeight: 18,
  },
});

export default ReportsScreen;
