import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off } from 'firebase/database';
import { database } from '../firebaseConfig';
import { User, Errand } from '../types';
import { colors } from '../constants/colors';

interface AnalyticsData {
  totalUsers: number;
  totalErrands: number;
  totalRevenue: number;
  activeRunners: number;
  verifiedUsers: number;
  pendingVerifications: number;
  completedErrands: number;
  cancelledErrands: number;
}

const AnalyticsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData>({
    totalUsers: 0,
    totalErrands: 0,
    totalRevenue: 0,
    activeRunners: 0,
    verifiedUsers: 0,
    pendingVerifications: 0,
    completedErrands: 0,
    cancelledErrands: 0,
  });
  const [selectedPeriod, setSelectedPeriod] = useState<'7' | '30' | '90' | '365'>('30');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadAnalyticsData();
    return () => {
      const usersRef = ref(database, 'users');
      const errandsRef = ref(database, 'errands');
      const verificationsRef = ref(database, 'verifications');
      off(usersRef);
      off(errandsRef);
      off(verificationsRef);
    };
  }, []);

  const loadAnalyticsData = () => {
    // Load users data
    const usersRef = ref(database, 'users');
    onValue(usersRef, (snapshot) => {
      const users = snapshot.val() || {};
      const usersArray = Object.values(users) as User[];
      
      const totalUsers = usersArray.length;
      const verifiedUsers = usersArray.filter(u => u.status === 'verified').length;
      const activeRunners = usersArray.filter(u => u.role === 'runner' && u.status === 'verified').length;
      
      setAnalyticsData(prev => ({
        ...prev,
        totalUsers,
        verifiedUsers,
        activeRunners,
      }));
    });

    // Load errands data
    const errandsRef = ref(database, 'errands');
    onValue(errandsRef, (snapshot) => {
      const errands = snapshot.val() || {};
      const errandsArray = Object.values(errands) as Errand[];
      
      const totalErrands = errandsArray.length;
      const completedErrands = errandsArray.filter(e => e.status === 'completed').length;
      const cancelledErrands = errandsArray.filter(e => e.status === 'cancelled').length;
      const totalRevenue = errandsArray
        .filter(e => e.status === 'completed')
        .reduce((sum, e) => sum + e.amount, 0);
      
      setAnalyticsData(prev => ({
        ...prev,
        totalErrands,
        completedErrands,
        cancelledErrands,
        totalRevenue,
      }));
    });

    // Load verifications data
    const verificationsRef = ref(database, 'verifications');
    onValue(verificationsRef, (snapshot) => {
      const verifications = snapshot.val() || {};
      const verificationsArray = Object.values(verifications);
      const pendingVerifications = verificationsArray.filter((v: any) => v.status === 'pending').length;
      
      setAnalyticsData(prev => ({
        ...prev,
        pendingVerifications,
      }));
    });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => {
      loadAnalyticsData();
      setRefreshing(false);
    }, 1000);
  };

  const renderMetricCard = (title: string, value: number, subtitle: string, color: string, iconName: keyof typeof MaterialIcons.glyphMap) => (
    <View style={[styles.metricCard, { borderTopColor: color }]}>
      <View style={[styles.metricIcon, { backgroundColor: color }]}>
        <MaterialIcons name={iconName} size={28} color={colors.white} />
      </View>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricTitle}>{title}</Text>
      <Text style={styles.metricSubtitle}>{subtitle}</Text>
    </View>
  );

  const renderPeriodSelector = (period: typeof selectedPeriod) => (
    <TouchableOpacity
      key={period}
      style={[
        styles.periodButton,
        selectedPeriod === period && styles.periodButtonActive,
      ]}
      onPress={() => setSelectedPeriod(period)}
    >
      <Text style={[
        styles.periodButtonText,
        selectedPeriod === period && styles.periodButtonTextActive,
      ]}>
        {period === '7' ? '7 days' : period === '30' ? '30 days' : period === '90' ? '90 days' : '1 year'}
      </Text>
    </TouchableOpacity>
  );

  const renderSection = (title: string, children: React.ReactNode) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Platform Analytics</Text>
        <Text style={styles.subtitle}>Monitor platform performance and growth</Text>
      </View>

      {/* Period Selector */}
      <View style={styles.periodContainer}>
        <Text style={styles.periodTitle}>Time Period</Text>
        <View style={styles.periodButtons}>
          {(['7', '30', '90', '365'] as const).map(renderPeriodSelector)}
        </View>
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Overview Metrics */}
        {renderSection('Overview', (
          <View style={styles.metricsGrid}>
            {renderMetricCard('Total Users', analyticsData.totalUsers, 'Registered users', colors.primary, 'people')}
            {renderMetricCard('Active Runners', analyticsData.activeRunners, 'Verified runners', colors.success, 'directions-run')}
            {renderMetricCard('Total Errands', analyticsData.totalErrands, 'All errands created', colors.info, 'assignment')}
            {renderMetricCard('Total Revenue', analyticsData.totalRevenue, 'From completed errands', colors.warning, 'attach-money')}
          </View>
        ))}

        {/* User Analytics */}
        {renderSection('User Analytics', (
          <View style={styles.analyticsGrid}>
            <View style={styles.analyticsCard}>
              <Text style={styles.analyticsTitle}>User Status</Text>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Verified Users</Text>
                <Text style={styles.analyticsValue}>{analyticsData.verifiedUsers}</Text>
              </View>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Pending Verifications</Text>
                <Text style={styles.analyticsValue}>{analyticsData.pendingVerifications}</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[
                  styles.progressFill,
                  { 
                    width: `${(analyticsData.verifiedUsers / Math.max(analyticsData.totalUsers, 1)) * 100}%`,
                    backgroundColor: colors.success,
                  }
                ]} />
              </View>
              <Text style={styles.progressText}>
                {Math.round((analyticsData.verifiedUsers / Math.max(analyticsData.totalUsers, 1)) * 100)}% verified
              </Text>
            </View>

            <View style={styles.analyticsCard}>
              <Text style={styles.analyticsTitle}>User Roles</Text>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Clients</Text>
                <Text style={styles.analyticsValue}>{analyticsData.totalUsers - analyticsData.activeRunners}</Text>
              </View>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Runners</Text>
                <Text style={styles.analyticsValue}>{analyticsData.activeRunners}</Text>
              </View>
              <View style={styles.roleDistribution}>
                <View style={[
                  styles.roleSegment,
                  { 
                    flex: analyticsData.totalUsers - analyticsData.activeRunners,
                    backgroundColor: colors.primary,
                  }
                ]} />
                <View style={[
                  styles.roleSegment,
                  { 
                    flex: analyticsData.activeRunners,
                    backgroundColor: colors.success,
                  }
                ]} />
              </View>
            </View>
          </View>
        ))}

        {/* Errand Analytics */}
        {renderSection('Errand Analytics', (
          <View style={styles.analyticsGrid}>
            <View style={styles.analyticsCard}>
              <Text style={styles.analyticsTitle}>Errand Status</Text>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Completed</Text>
                <Text style={styles.analyticsValue}>{analyticsData.completedErrands}</Text>
              </View>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Cancelled</Text>
                <Text style={styles.analyticsValue}>{analyticsData.cancelledErrands}</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[
                  styles.progressFill,
                  { 
                    width: `${(analyticsData.completedErrands / Math.max(analyticsData.totalErrands, 1)) * 100}%`,
                    backgroundColor: colors.success,
                  }
                ]} />
              </View>
              <Text style={styles.progressText}>
                {Math.round((analyticsData.completedErrands / Math.max(analyticsData.totalErrands, 1)) * 100)}% completion rate
              </Text>
            </View>

            <View style={styles.analyticsCard}>
              <Text style={styles.analyticsTitle}>Revenue Metrics</Text>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Total Revenue</Text>
                <Text style={styles.analyticsValue}>${analyticsData.totalRevenue}</Text>
              </View>
              <View style={styles.analyticsItem}>
                <Text style={styles.analyticsLabel}>Avg per Errand</Text>
                <Text style={styles.analyticsValue}>
                  ${analyticsData.completedErrands > 0 
                    ? (analyticsData.totalRevenue / analyticsData.completedErrands).toFixed(2)
                    : '0.00'}
                </Text>
              </View>
              <View style={styles.revenueIndicator}>
                <View style={styles.revenueTrendContent}>
                  <MaterialIcons name="trending-up" size={16} color={colors.success} />
                  <Text style={[styles.revenueTrend, { color: colors.success }]}> +23% vs last period</Text>
                </View>
              </View>
            </View>
          </View>
        ))}

        {/* Performance Insights */}
        {renderSection('Performance Insights', (
          <View style={styles.insightsContainer}>
            <View style={styles.insightCard}>
              <View style={[styles.insightIconContainer, { backgroundColor: colors.success + '20' }]}>
                <MaterialIcons name="check-circle" size={24} color={colors.success} />
              </View>
              <View style={styles.insightContent}>
                <Text style={styles.insightTitle}>High Completion Rate</Text>
                <Text style={styles.insightText}>
                  {analyticsData.totalErrands > 0 
                    ? `${Math.round((analyticsData.completedErrands / analyticsData.totalErrands) * 100)}%`
                    : '0%'} of errands are being completed successfully
                </Text>
              </View>
            </View>

            <View style={styles.insightCard}>
              <View style={[styles.insightIconContainer, { backgroundColor: colors.primary + '20' }]}>
                <MaterialIcons name="people" size={24} color={colors.primary} />
              </View>
              <View style={styles.insightContent}>
                <Text style={styles.insightTitle}>User Growth</Text>
                <Text style={styles.insightText}>
                  Platform has {analyticsData.totalUsers} registered users with {analyticsData.activeRunners} active runners
                </Text>
              </View>
            </View>

            <View style={styles.insightCard}>
              <View style={[styles.insightIconContainer, { backgroundColor: colors.warning + '20' }]}>
                <MaterialIcons name="attach-money" size={24} color={colors.warning} />
              </View>
              <View style={styles.insightContent}>
                <Text style={styles.insightTitle}>Revenue Performance</Text>
                <Text style={styles.insightText}>
                  ${analyticsData.totalRevenue} total revenue with strong growth trajectory
                </Text>
              </View>
            </View>
          </View>
        ))}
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
  periodContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  periodTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  periodButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  periodButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.border,
  },
  periodButtonActive: {
    backgroundColor: colors.primary,
  },
  periodButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.gray,
  },
  periodButtonTextActive: {
    color: colors.white,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.dark,
    marginBottom: 16,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  metricCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderTopWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  metricIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  metricIconText: {
    fontSize: 20,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.dark,
    marginBottom: 4,
  },
  metricTitle: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 2,
  },
  metricSubtitle: {
    fontSize: 12,
    color: colors.success,
  },
  analyticsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  analyticsCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  analyticsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 12,
  },
  analyticsItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  analyticsLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  analyticsValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.dark,
  },
  progressBar: {
    height: 8,
    backgroundColor: colors.border,
    borderRadius: 4,
    marginBottom: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressText: {
    fontSize: 12,
    color: colors.gray,
    textAlign: 'center',
  },
  roleDistribution: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 8,
  },
  roleSegment: {
    height: '100%',
  },
  revenueIndicator: {
    marginTop: 12,
  },
  revenueTrendContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  revenueTrend: {
    fontSize: 12,
    fontWeight: '600',
  },
  insightsContainer: {
    gap: 12,
  },
  insightCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  insightIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  insightIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  insightContent: {
    flex: 1,
  },
  insightTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.dark,
    marginBottom: 4,
  },
  insightText: {
    fontSize: 14,
    color: colors.gray,
    flex: 1,
  },
});

export default AnalyticsScreen;
