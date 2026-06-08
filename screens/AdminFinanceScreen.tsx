import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  FlatList,
  Image,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, update, get, push } from 'firebase/database';
import { database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import { User, WalletTransaction } from '../types';
import Button from '../components/Button';
import { logActivity } from '../utils/activityLogger';

const AdminFinanceScreen: React.FC<{ route: any; navigation: any }> = ({ route, navigation }) => {
  const { userId } = route.params || {};
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [users, setUsers] = useState<Record<string, User>>({});
  const [stats, setStats] = useState({
    totalSystemRevenue: 0,
    totalRunnerEarnings: 0,
    netSystemBalance: 0,
    pendingVerifications: 0,
  });
  const [selectedTransaction, setSelectedTransaction] = useState<WalletTransaction | null>(null);
  const [showProofModal, setShowProofModal] = useState(false);
  const [showEditBalanceModal, setShowEditBalanceModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [newBalance, setNewBalance] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'deposit' | 'withdrawal' | 'users'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const transactionsRef = ref(database, 'wallet_transactions');
    const unsubscribe = onValue(transactionsRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const list = Object.values(data) as WalletTransaction[];
        setTransactions(list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
        
        const pending = list.filter(t => t.status === 'pending').length;
        setStats(prev => ({ ...prev, pendingVerifications: pending }));
      }
    });

    const usersRef = ref(database, 'users');
    onValue(usersRef, (snapshot) => {
      if (snapshot.exists()) {
        const usersData = snapshot.val();
        setUsers(usersData);

        // If userId was passed in params, auto-open edit modal
        if (userId && usersData[userId]) {
          const user = { uid: userId, ...usersData[userId] };
          setEditingUser(user);
          setNewBalance((user.walletBalance || 0).toString());
          setShowEditBalanceModal(true);
        }
      }
    });

    const systemRef = ref(database, 'system/finance');
    onValue(systemRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        setStats(prev => ({
          ...prev,
          totalSystemRevenue: data.totalRevenue || 0,
          totalRunnerEarnings: data.totalRunnerPayouts || 0,
          netSystemBalance: data.netBalance || 0,
        }));
      }
    });

    return () => {
      // Cleanup
    };
  }, [userId]);

  const handleApproveTransaction = async (transaction: WalletTransaction) => {
    const isDeposit = transaction.type === 'deposit';
    Alert.alert(
      isDeposit ? 'Approve Deposit' : 'Approve Withdrawal',
      `Are you sure you want to approve this N$${transaction.amount} ${transaction.type}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              // 1. Update transaction status
              await update(ref(database, `wallet_transactions/${transaction.id}`), {
                status: 'completed',
                reviewedAt: new Date().toISOString(),
                reviewedBy: 'admin',
              });

              // 2. Update user balance
              const userRef = ref(database, `users/${transaction.userId}`);
              const userSnapshot = await get(userRef);
              if (userSnapshot.exists()) {
                const userData = userSnapshot.val() as User;
                const balanceChange = isDeposit ? transaction.amount : -transaction.amount;
                const newBal = (userData.walletBalance || 0) + balanceChange;
                await update(userRef, { walletBalance: newBal });

                // Send notification
                await push(ref(database, `notifications/${transaction.userId}`), {
                  title: isDeposit ? 'Deposit Approved' : 'Withdrawal Processed',
                  message: `Your ${transaction.type} of N$ ${transaction.amount} has been ${isDeposit ? 'approved' : 'processed'}. Your new balance is N$ ${newBal.toFixed(2)}.`,
                  type: 'wallet_update',
                  createdAt: new Date().toISOString(),
                  read: false,
                });

                // Log Activity
                await logActivity(
                  'admin',
                  'Administrator',
                  isDeposit ? 'payment_deposit' : 'payment_withdrawal',
                  `Approved ${transaction.type} of N$ ${transaction.amount} for ${userData.fullName}`
                );
              }

              Alert.alert('Success', 'Transaction approved and wallet updated.');
              setShowProofModal(false);
            } catch (error) {
              Alert.alert('Error', 'Failed to approve transaction.');
            }
          }
        }
      ]
    );
  };

  const handleEditBalance = async () => {
    if (!editingUser || !newBalance || isNaN(Number(newBalance))) {
      Alert.alert('Error', 'Please enter a valid balance.');
      return;
    }

    try {
      const balance = Number(newBalance);
      const currentBalance = editingUser.walletBalance || 0;
      const difference = balance - currentBalance;

      if (difference === 0) {
        setShowEditBalanceModal(false);
        return;
      }

      const updates: any = {};
      updates[`users/${editingUser.uid}/walletBalance`] = balance;

      // Create a transaction record for the adjustment
      const transactionRef = push(ref(database, 'wallet_transactions'));
      const transactionId = transactionRef.key;
      
      const adjustmentTransaction: WalletTransaction = {
        id: transactionId!,
        userId: editingUser.uid,
        amount: Math.abs(difference),
        type: difference > 0 ? 'deposit' : 'withdrawal',
        status: 'completed',
        method: 'wallet',
        createdAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedBy: 'admin',
        notes: `Admin manual adjustment from N$ ${currentBalance.toFixed(2)} to N$ ${balance.toFixed(2)}`,
      };

      updates[`wallet_transactions/${transactionId}`] = adjustmentTransaction;

      await update(ref(database), updates);

      // Send notification
      await push(ref(database, `notifications/${editingUser.uid}`), {
        title: 'Wallet Balance Adjusted',
        message: `An admin has adjusted your wallet balance to N$ ${balance.toFixed(2)}.`,
        type: 'wallet_adjustment',
        createdAt: new Date().toISOString(),
        read: false,
      });

      // Log Activity
      await logActivity(
        'admin',
        'Administrator',
        'wallet_adjustment',
        `Manually adjusted balance for ${editingUser.fullName} from N$ ${currentBalance.toFixed(2)} to N$ ${balance.toFixed(2)}`
      );

      Alert.alert('Success', 'User balance updated and transaction logged.');
      setShowEditBalanceModal(false);
      setEditingUser(null);
      setNewBalance('');
    } catch (error) {
      Alert.alert('Error', 'Failed to update balance.');
    }
  };

  const filteredTransactions = transactions.filter(t => {
    if (filterType === 'users') return false;
    const matchesType = filterType === 'all' || t.type === filterType;
    const user = users[t.userId];
    const matchesSearch = !searchQuery || 
      user?.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user?.email?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesType && matchesSearch;
  });

  const filteredUsers = Object.values(users)
    .filter(u => u.role !== 'admin' && (
      !searchQuery || 
      u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase())
    ));

  const handleRejectTransaction = async (transaction: WalletTransaction) => {
    Alert.alert(
      'Reject Payment',
      'Reason for rejection?',
      [
        { text: 'Invalid Proof', onPress: () => processReject(transaction, 'Invalid Proof') },
        { text: 'Funds Not Received', onPress: () => processReject(transaction, 'Funds Not Received') },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const processReject = async (transaction: WalletTransaction, reason: string) => {
    try {
      await update(ref(database, `wallet_transactions/${transaction.id}`), {
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
        notes: reason,
      });
      Alert.alert('Rejected', 'Transaction has been rejected.');
      setShowProofModal(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to reject transaction.');
    }
  };

  const renderTransactionItem = ({ item }: { item: WalletTransaction }) => {
    const user = users[item.userId];
    const isWithdrawal = item.type === 'withdrawal';
    
    return (
      <TouchableOpacity 
        style={styles.transactionItem}
        onPress={() => {
          setSelectedTransaction(item);
          setShowProofModal(true);
        }}
      >
        <View style={styles.transactionLeft}>
          <View style={[styles.methodIcon, { backgroundColor: isWithdrawal ? colors.danger + '20' : colors.success + '20' }]}>
            <MaterialIcons 
              name={isWithdrawal ? 'file-upload' : 'file-download'} 
              size={24} 
              color={isWithdrawal ? colors.danger : colors.success} 
            />
          </View>
          <View style={styles.transactionInfo}>
            <Text style={styles.userName}>{user?.fullName || 'Unknown User'}</Text>
            <Text style={styles.transactionDate}>
              {new Date(item.createdAt).toLocaleDateString()} • {item.type.toUpperCase()}
            </Text>
          </View>
        </View>
        <View style={styles.transactionRight}>
          <Text style={[styles.transactionAmount, { color: isWithdrawal ? colors.danger : colors.success }]}>
            {isWithdrawal ? '-' : '+'} N$ {item.amount.toFixed(2)}
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) + '20' }]}>
            <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>{item.status.toUpperCase()}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return colors.success;
      case 'pending': return colors.warning;
      case 'rejected': return colors.danger;
      default: return colors.gray;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Financial Management</Text>
      </View>

      <View style={styles.statsContainer}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Total Revenue</Text>
          <Text style={styles.statValue}>N$ {stats.totalSystemRevenue.toFixed(2)}</Text>
          <Text style={styles.statSub}>Total intake</Text>
        </View>
        <View style={[styles.statBox, { backgroundColor: colors.primary + '10' }]}>
          <Text style={[styles.statLabel, { color: colors.primary }]}>Net Profit</Text>
          <Text style={[styles.statValue, { color: colors.primary }]}>N$ {stats.netSystemBalance.toFixed(2)}</Text>
          <Text style={styles.statSub}>System fees</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Runner Payouts</Text>
          <Text style={styles.statValue}>N$ {stats.totalRunnerEarnings.toFixed(2)}</Text>
          <Text style={styles.statSub}>Total paid out</Text>
        </View>
      </View>

      {stats.pendingVerifications > 0 && (
        <View style={styles.alertBox}>
          <MaterialIcons name="warning" size={20} color={colors.warning} />
          <Text style={styles.alertText}>{stats.pendingVerifications} deposits waiting for verification</Text>
        </View>
      )}

      <View style={styles.filterSection}>
        <View style={styles.searchBox}>
          <MaterialIcons name="search" size={20} color={colors.gray} />
          <TextInput
            style={styles.searchInput}
            placeholder={filterType === 'users' ? "Search users..." : "Search transactions..."}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterTabs}>
          {(['all', 'deposit', 'withdrawal', 'users'] as const).map(type => (
            <TouchableOpacity
              key={type}
              style={[styles.filterTab, filterType === type && styles.filterTabActive]}
              onPress={() => setFilterType(type)}
            >
              <Text style={[styles.filterTabText, filterType === type && styles.filterTabTextActive]}>
                {type.charAt(0).toUpperCase() + type.slice(1)}s
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={styles.listSection}>
        {filterType === 'users' ? (
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>User Balances ({filteredUsers.length})</Text>
            <FlatList
              data={filteredUsers}
              renderItem={({ item }) => (
                <TouchableOpacity 
                  style={styles.userListItem}
                  onPress={() => {
                    setEditingUser(item);
                    setNewBalance((item.walletBalance || 0).toString());
                    setShowEditBalanceModal(true);
                  }}
                >
                  <View>
                    <Text style={styles.userListName}>{item.fullName}</Text>
                    <Text style={styles.userListEmail}>{item.email}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.userListBalance}>N$ {(item.walletBalance || 0).toFixed(2)}</Text>
                    <Text style={[styles.userListEmail, { fontSize: 10 }]}>Edit Balance</Text>
                  </View>
                </TouchableOpacity>
              )}
              keyExtractor={item => item.uid}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText}>No users found</Text>
                </View>
              }
            />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Transactions ({filteredTransactions.length})</Text>
            <FlatList
              data={filteredTransactions}
              renderItem={renderTransactionItem}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText}>No transactions found</Text>
                </View>
              }
            />
          </View>
        )}
      </View>

      {/* Proof Modal */}
      <Modal
        visible={showProofModal}
        transparent={true}
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Transaction Details</Text>
              <TouchableOpacity onPress={() => setShowProofModal(false)}>
                <MaterialIcons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.modalBody}>
              <View style={styles.proofDetails}>
                <Text style={styles.detailLabel}>Type: <Text style={[styles.detailValue, { color: selectedTransaction?.type === 'withdrawal' ? colors.danger : colors.success }]}>{selectedTransaction?.type.toUpperCase()}</Text></Text>
                <Text style={styles.detailLabel}>User: <Text style={styles.detailValue}>{users[selectedTransaction?.userId || '']?.fullName}</Text></Text>
                <Text style={styles.detailLabel}>Amount: <Text style={styles.detailValue}>N$ {selectedTransaction?.amount.toFixed(2)}</Text></Text>
                <Text style={styles.detailLabel}>Method: <Text style={styles.detailValue}>{selectedTransaction?.method.toUpperCase()}</Text></Text>
                <Text style={styles.detailLabel}>Date: <Text style={styles.detailValue}>{selectedTransaction && new Date(selectedTransaction.createdAt).toLocaleString()}</Text></Text>
              </View>

              {selectedTransaction?.type === 'deposit' && selectedTransaction?.proofOfPayment && (
                <View style={styles.proofContainer}>
                  <Text style={styles.proofTitle}>Proof of Payment</Text>
                  <Image 
                    source={{ uri: selectedTransaction.proofOfPayment }} 
                    style={styles.proofImage}
                    resizeMode="contain"
                  />
                </View>
              )}
            </ScrollView>

            {selectedTransaction?.status === 'pending' && (
              <View style={styles.modalActions}>
                <Button
                  title={selectedTransaction?.type === 'deposit' ? "Approve & Top-up" : "Approve & Deduct"}
                  onPress={() => handleApproveTransaction(selectedTransaction)}
                  style={styles.approveButton}
                />
                <Button
                  title="Reject Request"
                  onPress={() => handleRejectTransaction(selectedTransaction)}
                  variant="outline"
                  style={styles.rejectButton}
                />
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Edit Balance Modal */}
      <Modal
        visible={showEditBalanceModal}
        transparent={true}
        animationType="slide"
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit User Balances</Text>
              <TouchableOpacity onPress={() => {
                setShowEditBalanceModal(false);
                setEditingUser(null);
                setSearchQuery('');
              }}>
                <MaterialIcons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <MaterialIcons name="search" size={20} color={colors.gray} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by name or email..."
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>

            <ScrollView style={styles.modalBody}>
              {editingUser ? (
                <View style={styles.editSection}>
                  <Text style={styles.editLabel}>Editing Balance for {editingUser.fullName}</Text>
                  <Text style={styles.currentBalance}>Current: N$ {(editingUser.walletBalance || 0).toFixed(2)}</Text>
                  <TextInput
                    style={styles.balanceInput}
                    placeholder="Enter new balance"
                    keyboardType="numeric"
                    value={newBalance}
                    onChangeText={setNewBalance}
                    autoFocus
                  />
                  <View style={styles.editActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => {
                        setEditingUser(null);
                        setNewBalance('');
                      }}
                      style={styles.editBtn}
                    />
                    <Button
                      title="Update Balance"
                      onPress={handleEditBalance}
                      style={styles.editBtn}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.usersList}>
                  {Object.values(users)
                    .filter(u => u.role !== 'admin' && (
                      !searchQuery || 
                      u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      u.email.toLowerCase().includes(searchQuery.toLowerCase())
                    ))
                    .map(user => (
                      <TouchableOpacity 
                        key={user.uid} 
                        style={styles.userListItem}
                        onPress={() => {
                          setEditingUser(user);
                          setNewBalance((user.walletBalance || 0).toString());
                        }}
                      >
                        <View>
                          <Text style={styles.userListName}>{user.fullName}</Text>
                          <Text style={styles.userListEmail}>{user.email}</Text>
                        </View>
                        <Text style={styles.userListBalance}>N$ {(user.walletBalance || 0).toFixed(2)}</Text>
                      </TouchableOpacity>
                    ))
                  }
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  statsContainer: {
    flexDirection: 'row',
    padding: 15,
    justifyContent: 'space-between',
  },
  statBox: {
    flex: 0.48,
    backgroundColor: colors.white,
    padding: 15,
    borderRadius: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  statLabel: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 5,
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
  },
  statSub: {
    fontSize: 10,
    color: colors.gray,
    marginTop: 5,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning + '20',
    margin: 15,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.warning + '40',
  },
  alertText: {
    marginLeft: 10,
    color: colors.warning,
    fontWeight: '600',
    fontSize: 14,
  },
  filterSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    marginBottom: 10,
    gap: 10,
  },
  filterTabs: {
    flex: 1,
  },
  filterTab: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.white,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterTabText: {
    fontSize: 12,
    color: colors.gray,
    fontWeight: '600',
  },
  filterTabTextActive: {
    color: colors.white,
  },
  manageUsersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '10',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  manageUsersText: {
    marginLeft: 5,
    fontSize: 12,
    color: colors.primary,
    fontWeight: 'bold',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 15,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    marginLeft: 8,
    fontSize: 14,
  },
  editSection: {
    padding: 10,
  },
  editLabel: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 5,
  },
  currentBalance: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 15,
  },
  balanceInput: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 15,
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  editBtn: {
    flex: 0.48,
  },
  usersList: {
    gap: 10,
  },
  userListItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: 15,
    borderRadius: 12,
  },
  userListName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
  },
  userListEmail: {
    fontSize: 12,
    color: colors.gray,
  },
  userListBalance: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.primary,
  },
  listSection: {
    flex: 1,
    padding: 15,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 15,
  },
  listContent: {
    paddingBottom: 20,
  },
  transactionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderBottomColor: colors.border,
  },
  transactionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  methodIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  transactionInfo: {
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  transactionDate: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 2,
  },
  transactionRight: {
    alignItems: 'flex-end',
  },
  transactionAmount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 5,
  },
  statusText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 50,
  },
  emptyText: {
    color: colors.gray,
    fontSize: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: colors.white,
    borderRadius: 20,
    maxHeight: '80%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
  },
  modalBody: {
    marginBottom: 20,
  },
  proofDetails: {
    backgroundColor: colors.background,
    padding: 15,
    borderRadius: 12,
    marginBottom: 15,
  },
  detailLabel: {
    fontSize: 14,
    color: colors.gray,
    marginBottom: 5,
  },
  detailValue: {
    color: colors.text,
    fontWeight: '600',
  },
  proofImage: {
    width: '100%',
    height: 400,
    borderRadius: 12,
    backgroundColor: '#eee',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionButton: {
    flex: 0.48,
  },
});

export default AdminFinanceScreen;
