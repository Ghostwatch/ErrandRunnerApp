import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors } from '../constants/colors';
import { UserRole } from '../types';

interface NavItem {
  id: string;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
}

interface BottomNavigationProps {
  activeTab: string;
  onTabPress: (tabId: string) => void;
  userRole: UserRole;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ activeTab, onTabPress, userRole }) => {
  const navItems: Record<UserRole, NavItem[]> = {
    admin: [
      { id: 'Dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'Users', label: 'Users', icon: 'people' },
      { id: 'Errands', label: 'Errands', icon: 'list-alt' },
      { id: 'Verifications', label: 'Verifications', icon: 'verified-user' },
      { id: 'Notifications', label: 'Notifications', icon: 'notifications' },
      { id: 'Settings', label: 'Settings', icon: 'settings' },
    ],
    runner: [
      { id: 'Dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'AvailableErrands', label: 'Available', icon: 'search' },
      { id: 'MyErrands', label: 'My Errands', icon: 'assignment' },
      { id: 'Notifications', label: 'Notifications', icon: 'notifications' },
      { id: 'Profile', label: 'Profile', icon: 'person' },
    ],
    client: [
      { id: 'Dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'PostErrand', label: 'Post Errand', icon: 'add-circle' },
      { id: 'MyErrands', label: 'My Errands', icon: 'assignment' },
      { id: 'Notifications', label: 'Notifications', icon: 'notifications' },
      { id: 'Profile', label: 'Profile', icon: 'person' },
    ],
  };

  const currentNavItems = navItems[userRole] || [];

  return (
    <View style={styles.container}>
      {currentNavItems.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <TouchableOpacity
            key={item.id}
            style={styles.navItem}
            onPress={() => onTabPress(item.id)}
            activeOpacity={0.7}
          >
            <MaterialIcons
              name={item.icon}
              size={24}
              color={isActive ? colors.primary : colors.gray}
            />
            <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingBottom: 5,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabel: {
    fontSize: 11,
    color: colors.gray,
    marginTop: 4,
    fontWeight: '500',
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '600',
  },
});

export default BottomNavigation;
