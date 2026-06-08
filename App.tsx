import React, { useState, useEffect } from 'react';
import { View, StatusBar, Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, off, update } from 'firebase/database';
import { auth, database } from './firebaseConfig';
import LoginScreen from './screens/LoginScreen';
import SignupScreen from './screens/SignupScreen';
import DashboardScreen from './screens/DashboardScreen';
import UserDashboardScreen from './screens/UserDashboardScreen';
import UsersScreen from './screens/UsersScreen';
import AddUserScreen from './screens/AddUserScreen';
import UserDetailsScreen from './screens/UserDetailsScreen';
import EditUserScreen from './screens/EditUserScreen';
import ErrandsScreen from './screens/ErrandsScreen';
import ErrandDetailsScreen from './screens/ErrandDetailsScreen';
import PostErrandScreen from './screens/PostErrandScreen';
import AddErrandScreen from './screens/AddErrandScreen';
import AvailableErrandsScreen from './screens/AvailableErrandsScreen';
import MyErrandsScreen from './screens/MyErrandsScreen';
import ProfileScreen from './screens/ProfileScreen';
import VerificationsScreen from './screens/VerificationsScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import NotificationDetailsScreen from './screens/NotificationDetailsScreen';
import VerificationRequiredScreen from './screens/VerificationRequiredScreen';
import AnalyticsScreen from './screens/AnalyticsScreen';
import SettingsScreen from './screens/SettingsScreen';
import ChangePasswordScreen from './screens/ChangePasswordScreen';
import DeliveryConfirmationScreen from './screens/DeliveryConfirmationScreen';
import PublicProfileScreen from './screens/PublicProfileScreen';
import ChatScreen from './screens/ChatScreen';
import ChatListScreen from './screens/ChatListScreen';
import PaymentMethodsScreen from './screens/PaymentMethodsScreen';
import AdminFinanceScreen from './screens/AdminFinanceScreen';
import AdminPricingScreen from './screens/AdminPricingScreen';
import ReportsScreen from './screens/ReportsScreen';
import { colors } from './constants/colors';
import { User, UserRole } from './types';
import { setupAppPermissions } from './utils/permissions';
import { NetworkProvider } from './contexts/NetworkContext';
import { NotificationProvider, useNotificationCount } from './contexts/NotificationContext';
import { LocationProvider } from './contexts/LocationContext';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { ActivityIndicator, Image, Text } from 'react-native';

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

// Configure how notifications are handled when the app is foregrounded
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    // Modern SDK alternatives
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

const AuthNavigator = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      cardStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="Signup" component={SignupScreen} />
  </Stack.Navigator>
);

const AdminTabs = () => {
  const { unreadCount, unreadChatCount } = useNotificationCount();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof MaterialIcons.glyphMap = 'dashboard';
          
          if (route.name === 'Dashboard') iconName = 'dashboard';
          else if (route.name === 'Users') iconName = 'people';
          else if (route.name === 'Errands') iconName = 'list-alt';
          else if (route.name === 'Verifications') iconName = 'verified-user';
          else if (route.name === 'Chats') iconName = 'chat';
          else if (route.name === 'Notifications') iconName = 'notifications';
          else if (route.name === 'Settings') iconName = 'settings';
          
          return <MaterialIcons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.gray,
        headerShown: false,
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="Users" component={UsersScreen} />
      <Tab.Screen name="Errands" component={ErrandsScreen} />
      <Tab.Screen name="Verifications" component={VerificationsScreen} />
      <Tab.Screen 
        name="Chats" 
        component={ChatListScreen} 
        options={{
          tabBarBadge: unreadChatCount > 0 ? unreadChatCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen 
        name="Notifications" 
        component={NotificationsScreen}
        options={{
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
};

const RunnerTabs = () => {
  const { unreadCount, unreadChatCount } = useNotificationCount();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof MaterialIcons.glyphMap = 'dashboard';
          
          if (route.name === 'Hub') iconName = 'grid-view';
          else if (route.name === 'AvailableErrands') iconName = 'search';
          else if (route.name === 'MyErrands') iconName = 'assignment';
          else if (route.name === 'Chats') iconName = 'chat';
          else if (route.name === 'Notifications') iconName = 'notifications';
          else if (route.name === 'Profile') iconName = 'person';
          
          return <MaterialIcons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.gray,
        headerShown: false,
      })}
    >
      <Tab.Screen name="Hub" component={UserDashboardScreen} />
      <Tab.Screen name="AvailableErrands" component={AvailableErrandsScreen} />
      <Tab.Screen name="MyErrands" component={MyErrandsScreen} />
      <Tab.Screen 
        name="Chats" 
        component={ChatListScreen} 
        options={{
          tabBarBadge: unreadChatCount > 0 ? unreadChatCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen 
        name="Notifications" 
        component={NotificationsScreen}
        options={{
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
};

const ClientTabs = () => {
  const { unreadCount, unreadChatCount } = useNotificationCount();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof MaterialIcons.glyphMap = 'dashboard';
          
          if (route.name === 'Hub') iconName = 'grid-view';
          else if (route.name === 'PostErrand') iconName = 'add-circle';
          else if (route.name === 'MyErrands') iconName = 'assignment';
          else if (route.name === 'Chats') iconName = 'chat';
          else if (route.name === 'Notifications') iconName = 'notifications';
          else if (route.name === 'Profile') iconName = 'person';
          
          return <MaterialIcons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.gray,
        headerShown: false,
      })}
    >
      <Tab.Screen name="Hub" component={UserDashboardScreen} />
      <Tab.Screen name="PostErrand" component={PostErrandScreen} />
      <Tab.Screen name="MyErrands" component={MyErrandsScreen} />
      <Tab.Screen 
        name="Chats" 
        component={ChatListScreen} 
        options={{
          tabBarBadge: unreadChatCount > 0 ? unreadChatCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen 
        name="Notifications" 
        component={NotificationsScreen}
        options={{
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger },
        }}
      />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
};

const AdminNavigator = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      cardStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen name="AdminTabs" component={AdminTabs} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="AddUser" component={AddUserScreen} />
    <Stack.Screen name="UserDetails" component={UserDetailsScreen} />
    <Stack.Screen name="EditUser" component={EditUserScreen} />
    <Stack.Screen name="ErrandDetails" component={ErrandDetailsScreen} />
    <Stack.Screen name="EditErrand" component={ErrandDetailsScreen} />
    <Stack.Screen name="DeliveryConfirmation" component={DeliveryConfirmationScreen} />
    <Stack.Screen name="NotificationDetails" component={NotificationDetailsScreen} />
    <Stack.Screen name="VerificationRequired" component={VerificationRequiredScreen} />
    <Stack.Screen name="Analytics" component={AnalyticsScreen} />
    <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
    <Stack.Screen name="PublicProfile" component={PublicProfileScreen} />
    <Stack.Screen name="Chat" component={ChatScreen} />
    <Stack.Screen name="Users" component={UsersScreen} />
    <Stack.Screen name="Finance" component={AdminFinanceScreen} />
    <Stack.Screen name="Pricing" component={AdminPricingScreen} />
    <Stack.Screen name="Reports" component={ReportsScreen} />
    <Stack.Screen name="PaymentMethods" component={PaymentMethodsScreen} />
  </Stack.Navigator>
);

const ClientNavigator = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      cardStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen name="ClientTabs" component={ClientTabs} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="AddErrand" component={AddErrandScreen} />
    <Stack.Screen name="ErrandDetails" component={ErrandDetailsScreen} />
    <Stack.Screen name="DeliveryConfirmation" component={DeliveryConfirmationScreen} />
    <Stack.Screen name="NotificationDetails" component={NotificationDetailsScreen} />
    <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
    <Stack.Screen name="PublicProfile" component={PublicProfileScreen} />
    <Stack.Screen name="Chat" component={ChatScreen} />
    <Stack.Screen name="Users" component={UsersScreen} />
    <Stack.Screen name="VerificationRequired" component={VerificationRequiredScreen} />
    <Stack.Screen name="PaymentMethods" component={PaymentMethodsScreen} />
  </Stack.Navigator>
);

const RunnerNavigator = () => (
  <Stack.Navigator
    screenOptions={{
      headerShown: false,
      cardStyle: { backgroundColor: colors.background }
    }}
  >
    <Stack.Screen name="RunnerTabs" component={RunnerTabs} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="ErrandDetails" component={ErrandDetailsScreen} />
    <Stack.Screen name="DeliveryConfirmation" component={DeliveryConfirmationScreen} />
    <Stack.Screen name="NotificationDetails" component={NotificationDetailsScreen} />
    <Stack.Screen name="VerificationRequired" component={VerificationRequiredScreen} />
    <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
    <Stack.Screen name="PublicProfile" component={PublicProfileScreen} />
    <Stack.Screen name="Chat" component={ChatScreen} />
    <Stack.Screen name="Users" component={UsersScreen} />
    <Stack.Screen name="PaymentMethods" component={PaymentMethodsScreen} />
  </Stack.Navigator>
);

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userStatus, setUserStatus] = useState<'pending' | 'verified' | 'suspended' | null>(null);
  const [loading, setLoading] = useState(true);
  const [appIsReady, setAppIsReady] = useState(false);

  useEffect(() => {
    async function prepare() {
      try {
        // Setup app permissions
        await setupAppPermissions();
        
        // Setup notification listeners
        const subscription = Notifications.addNotificationReceivedListener(notification => {
          // Play sound and vibrate on receive if needed (handled by setNotificationHandler usually)
        });

        return () => {
          subscription.remove();
        };
      } catch (e) {
        console.warn(e);
      }
    }
    prepare();

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        
        // Fetch user data from database to get role and status
        const userRef = ref(database, `users/${firebaseUser.uid}`);
        onValue(userRef, (snapshot) => {
          const userData = snapshot.val() as User;
          if (userData) {
            setUserRole(userData.role);
            setUserStatus(userData.status);

            // If user is suspended, sign them out
            if (userData.status === 'suspended') {
              auth.signOut();
              Alert.alert(
                'Account Suspended',
                'Your account has been suspended. Please contact the administrator for assistance.',
                [{ text: 'OK' }]
              );
            }

            // Auto-suspension check for verification deadline
            if (userData.status !== 'suspended' && userData.verificationRequired && userData.verificationDeadline) {
              const deadline = new Date(userData.verificationDeadline);
              if (new Date() > deadline && !userData.verificationSubmittedAt) {
                // Deadline passed and not submitted
                update(ref(database, `users/${firebaseUser.uid}`), {
                  status: 'suspended',
                  suspensionReason: 'Verification deadline missed',
                  suspendedAt: new Date().toISOString(),
                });
              }
            }
          }
          setLoading(false);
          setAppIsReady(true);
          SplashScreen.hideAsync();
        });

        return () => off(userRef);
      } else {
        setUser(null);
        setUserRole(null);
        setUserStatus(null);
        setLoading(false);
        setAppIsReady(true);
        SplashScreen.hideAsync();
      }
    });

    return unsubscribe;
  }, []);

  if (!appIsReady || loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.white }}>
        <Image 
          source={require('./assets/splash-icon.png')} 
          style={{ width: 200, height: 200, marginBottom: 20 }} 
          resizeMode="contain"
        />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ marginTop: 10, color: colors.gray, fontSize: 16 }}>Loading ErrandRunner...</Text>
      </View>
    );
  }

  return (
    <NotificationProvider>
      <NetworkProvider>
        <LocationProvider>
          <NavigationContainer>
            <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
            {user ? (
              userRole === 'admin' ? (
                <AdminNavigator />
              ) : userRole === 'runner' ? (
                <RunnerNavigator />
              ) : (
                <ClientNavigator />
              )
            ) : (
              <AuthNavigator />
            )}
          </NavigationContainer>
        </LocationProvider>
      </NetworkProvider>
    </NotificationProvider>
  );
}
