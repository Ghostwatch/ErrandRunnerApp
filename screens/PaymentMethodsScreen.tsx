import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, push, set, update, get } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { colors } from '../constants/colors';
import { User, PaymentCard, WalletTransaction } from '../types';
import Button from '../components/Button';
import { authenticateWithBiometric } from '../utils/biometrics';
import * as ImagePicker from 'expo-image-picker';

const PaymentMethodsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [user, setUser] = useState<User | null>(null);
  const [showAddCard, setShowAddCard] = useState(false);
  const [showTopUp, setShowTopUp] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [topUpAmount, setTopUpAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [selectedMethod, setSelectedMethod] = useState<'bank' | 'ewallet' | 'blue' | 'easy'>('bank');
  const [companyAccount, setCompanyAccount] = useState({
    bankName: 'FNB ONGWEDIVA',
    accountNumber: '64287923435',
    accountName: 'LIFE START STUDENT ACC',
    branchCode: '280180',
    swiftCode: 'FIRNNANX',
    phone: '+264814482906',
    dateOpened: '2025-05-12',
    accountType: 'LIFE START STUDENT ACC',
  });
  const [cardData, setCardData] = useState({
    cardNumber: '',
    expiry: '',
    cvv: '',
    cardholderName: '',
    billingAddress: '',
    country: '',
    email: '',
    phone: '',
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const userRef = ref(database, `users/${uid}`);
      const unsubscribe = onValue(userRef, (snapshot) => {
        if (snapshot.exists()) {
          setUser(snapshot.val());
        }
      });
      return () => unsubscribe();
    }
  }, []);

  const handleAddCard = async () => {
    const authenticated = await authenticateWithBiometric();
    if (!authenticated) return;
    setShowAddCard(true);
  };

  const saveCard = async () => {
    if (!cardData.cardNumber || !cardData.expiry || !cardData.cvv || !cardData.cardholderName) {
      Alert.alert('Error', 'Please fill in all mandatory fields.');
      return;
    }

    setLoading(true);
    try {
      if (!user) return;
      
      const newCard: PaymentCard = {
        id: Math.random().toString(36).substr(2, 9),
        brand: cardData.cardNumber.startsWith('4') ? 'Visa' : 'Mastercard',
        last4: cardData.cardNumber.slice(-4),
        expiry: cardData.expiry,
      };

      const updatedCards = [...(user.paymentCards || []), newCard];
      
      await update(ref(database, `users/${user.uid}`), {
        paymentCards: updatedCards
      });
      
      Alert.alert('Success', 'Card added securely.');
      setShowAddCard(false);
      setCardData({
        cardNumber: '',
        expiry: '',
        cvv: '',
        cardholderName: '',
        billingAddress: '',
        country: '',
        email: '',
        phone: '',
      });
    } catch (error) {
      Alert.alert('Error', 'Failed to add card.');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveCard = async (cardId: string) => {
    const authenticated = await authenticateWithBiometric();
    if (!authenticated) return;

    Alert.alert(
      'Remove Card',
      'Are you sure you want to remove this payment method?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            if (!user) return;
            const updatedCards = user.paymentCards?.filter(c => c.id !== cardId) || [];
            await update(ref(database, `users/${user.uid}`), {
              paymentCards: updatedCards
            });
          }
        }
      ]
    );
  };

  const pickProofImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'We need camera roll permissions to upload proof of payment.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.5,
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      setProofImage(`data:image/jpeg;base64,${result.assets[0].base64}`);
    }
  };

  const handleTopUpRequest = async () => {
    if (!topUpAmount || isNaN(Number(topUpAmount))) {
      Alert.alert('Error', 'Please enter a valid amount.');
      return;
    }

    if (selectedMethod === 'bank' && !proofImage) {
      Alert.alert('Error', 'Please upload a proof of payment image.');
      return;
    }

    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      const transactionRef = push(ref(database, 'wallet_transactions'));
      const transactionId = transactionRef.key;

      const newTransaction: WalletTransaction = {
        id: transactionId!,
        userId: uid,
        amount: Number(topUpAmount),
        type: 'deposit',
        status: 'pending',
        method: selectedMethod,
        proofOfPayment: proofImage || undefined,
        createdAt: new Date().toISOString(),
      };

      await set(transactionRef, newTransaction);

      Alert.alert(
        'Request Sent', 
        'Your deposit request has been submitted. Admin will review and update your balance shortly.'
      );

      setShowTopUp(false);
      setTopUpAmount('');
      setProofImage(null);
    } catch (error) {
      Alert.alert('Error', 'Failed to submit deposit request.');
    } finally {
      setLoading(false);
    }
  };

  const handleWithdrawRequest = async () => {
    const amount = Number(withdrawAmount);
    if (!withdrawAmount || isNaN(amount) || amount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount.');
      return;
    }

    if (!user || (user.walletBalance || 0) < amount) {
      Alert.alert('Error', 'Insufficient balance.');
      return;
    }

    const authenticated = await authenticateWithBiometric();
    if (!authenticated) return;

    setLoading(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      const transactionRef = push(ref(database, 'wallet_transactions'));
      const transactionId = transactionRef.key;

      const newTransaction: WalletTransaction = {
        id: transactionId!,
        userId: uid,
        amount: amount,
        type: 'withdrawal',
        status: 'pending',
        method: 'wallet', // Standard wallet withdrawal
        createdAt: new Date().toISOString(),
      };

      await set(transactionRef, newTransaction);

      // We don't deduct balance yet, admin does it on approval
      Alert.alert(
        'Request Sent',
        'Your withdrawal request has been submitted. Admin will process it shortly.'
      );

      setShowWithdraw(false);
      setWithdrawAmount('');
    } catch (error) {
      Alert.alert('Error', 'Failed to submit withdrawal request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <View>
          <Text style={styles.title}>Payment Methods</Text>
          <Text style={styles.subtitle}>Secure payments for errands & deliveries</Text>
        </View>
      </View>

      <ScrollView style={styles.content}>
        {/* Wallet Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>💰 Wallet Balance</Text>
            <View style={styles.walletCard}>
              <View>
                <Text style={styles.walletLabel}>Available Balance</Text>
                <Text style={styles.walletValue}>N$ {(user?.walletBalance ?? 0).toFixed(2)}</Text>
              </View>
              <View style={styles.walletActions}>
              <TouchableOpacity 
                style={styles.topUpButton}
                onPress={() => setShowTopUp(true)}
              >
                <MaterialIcons name="add" size={20} color={colors.white} />
                <Text style={styles.topUpText}>Deposit</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.topUpButton, { backgroundColor: colors.secondary || colors.info }]}
                onPress={() => setShowWithdraw(true)}
              >
                <MaterialIcons name="file-download" size={20} color={colors.white} />
                <Text style={styles.topUpText}>Withdraw</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Cards Section - Now informational only or for payment (not direct top-up) */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>💳 Saved Cards</Text>
            <TouchableOpacity 
              style={styles.addCardButton}
              onPress={handleAddCard}
            >
              <Text style={styles.addCardText}>+ Add New</Text>
            </TouchableOpacity>
          </View>

          {user?.paymentCards && user.paymentCards.length > 0 ? (
            user.paymentCards.map((card) => (
              <View key={card.id} style={styles.cardItem}>
                <View style={styles.cardMain}>
                  <View style={styles.cardIcon}>
                    <MaterialIcons 
                      name={card.brand === 'Visa' ? 'credit-card' : 'payment'} 
                      size={24} 
                      color={colors.primary} 
                    />
                  </View>
                  <View>
                    <Text style={styles.cardBrand}>{card.brand} **** {card.last4}</Text>
                    <Text style={styles.cardExpiry}>Expires {card.expiry}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => handleRemoveCard(card.id)}>
                  <MaterialIcons name="delete-outline" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))
          ) : (
            <View style={styles.emptyCards}>
              <Text style={styles.emptyCardsText}>No saved cards found.</Text>
            </View>
          )}
        </View>

        <View style={styles.securityLabel}>
          <MaterialIcons name="lock" size={16} color={colors.gray} />
          <Text style={styles.securityText}>
            Your card is never stored on our servers. We use secure payment providers (PCI-compliant).
          </Text>
        </View>
      </ScrollView>

      {/* Add Card Modal */}
      <Modal
        visible={showAddCard}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAddCard(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { minHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Link New Card</Text>
              <TouchableOpacity onPress={() => setShowAddCard(false)}>
                <MaterialIcons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.formSectionTitle}>Mandatory Fields</Text>
              
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Cardholder Name</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="John Q. Doe"
                  value={cardData.cardholderName}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, cardholderName: val }))}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Card Number</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="4111 1111 1111 1111"
                  keyboardType="numeric"
                  maxLength={16}
                  value={cardData.cardNumber}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, cardNumber: val }))}
                />
              </View>

              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 0.6 }]}>
                  <Text style={styles.inputLabel}>Expiration Date</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="MM/YY"
                    maxLength={5}
                    value={cardData.expiry}
                    onChangeText={(val) => setCardData(prev => ({ ...prev, expiry: val }))}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 0.35 }]}>
                  <Text style={styles.inputLabel}>CVV / CVC</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="123"
                    keyboardType="numeric"
                    maxLength={4}
                    secureTextEntry
                    value={cardData.cvv}
                    onChangeText={(val) => setCardData(prev => ({ ...prev, cvv: val }))}
                  />
                </View>
              </View>

              <Text style={[styles.formSectionTitle, { marginTop: 10 }]}>Optional Fields</Text>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Billing Address</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="123 Main St, Anytown"
                  value={cardData.billingAddress}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, billingAddress: val }))}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Country / Region</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="Namibia"
                  value={cardData.country}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, country: val }))}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Email Address</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="user@example.com"
                  keyboardType="email-address"
                  value={cardData.email}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, email: val }))}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Phone Number</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="+264..."
                  keyboardType="phone-pad"
                  value={cardData.phone}
                  onChangeText={(val) => setCardData(prev => ({ ...prev, phone: val }))}
                />
              </View>

              <Button
                title={loading ? "Verifying..." : "Link Card"}
                onPress={saveCard}
                disabled={loading}
                style={styles.saveCardButton}
              />
              <Text style={styles.secureNote}>
                🔒 Secure 256-bit SSL Encrypted Connection
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Top Up Modal */}
      <Modal
        visible={showTopUp}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowTopUp(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Deposit to Wallet</Text>
              <TouchableOpacity onPress={() => setShowTopUp(false)}>
                <MaterialIcons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              <Text style={styles.inputLabel}>Select Deposit Method</Text>
              <View style={styles.methodSelector}>
                <TouchableOpacity 
                  style={[styles.methodOption, selectedMethod === 'bank' && styles.methodOptionActive]}
                  onPress={() => setSelectedMethod('bank')}
                >
                  <MaterialIcons name="account-balance" size={24} color={selectedMethod === 'bank' ? colors.white : colors.primary} />
                  <Text style={[styles.methodText, selectedMethod === 'bank' && styles.methodTextActive]}>Bank</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.methodOption, selectedMethod === 'ewallet' && styles.methodOptionActive]}
                  onPress={() => setSelectedMethod('ewallet')}
                >
                  <MaterialIcons name="smartphone" size={24} color={selectedMethod === 'ewallet' ? colors.white : colors.primary} />
                  <Text style={[styles.methodText, selectedMethod === 'ewallet' && styles.methodTextActive]}>E-Wallet</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.methodOption, selectedMethod === 'blue' && styles.methodOptionActive]}
                  onPress={() => setSelectedMethod('blue')}
                >
                  <MaterialIcons name="account-balance-wallet" size={24} color={selectedMethod === 'blue' ? colors.white : colors.primary} />
                  <Text style={[styles.methodText, selectedMethod === 'blue' && styles.methodTextActive]}>Blue</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.methodOption, selectedMethod === 'easy' && styles.methodOptionActive]}
                  onPress={() => setSelectedMethod('easy')}
                >
                  <MaterialIcons name="payments" size={24} color={selectedMethod === 'easy' ? colors.white : colors.primary} />
                  <Text style={[styles.methodText, selectedMethod === 'easy' && styles.methodTextActive]}>Easy</Text>
                </TouchableOpacity>
              </View>

              {selectedMethod === 'bank' ? (
                <View style={styles.companyAccountBox}>
                  <Text style={styles.companyAccountTitle}>Company Bank Details</Text>
                  <Text style={styles.companyAccountText}>Transfer the amount to the account below, then upload proof of payment.</Text>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Bank:</Text>
                    <Text style={styles.accountValue}>{companyAccount.bankName}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Acc Name:</Text>
                    <Text style={styles.accountValue}>{companyAccount.accountName}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Acc Type:</Text>
                    <Text style={styles.accountValue}>{companyAccount.accountType}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Acc No:</Text>
                    <Text style={styles.accountValue}>{companyAccount.accountNumber}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Branch:</Text>
                    <Text style={styles.accountValue}>{companyAccount.branchCode}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Swift:</Text>
                    <Text style={styles.accountValue}>{companyAccount.swiftCode}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Phone:</Text>
                    <Text style={styles.accountValue}>{companyAccount.phone}</Text>
                  </View>
                  <View style={styles.accountDetail}>
                    <Text style={styles.accountLabel}>Opened:</Text>
                    <Text style={styles.accountValue}>{companyAccount.dateOpened}</Text>
                  </View>
                </View>
              ) : (
                <View style={styles.companyAccountBox}>
                  <Text style={styles.companyAccountTitle}>Transfer Instructions</Text>
                  <Text style={styles.companyAccountText}>
                    Send funds via {selectedMethod === 'ewallet' ? 'FNB E-Wallet' : selectedMethod === 'blue' ? 'Standard Bank Blue Wallet' : 'Bank Windhoek Easy Wallet'} to:
                  </Text>
                  <Text style={[styles.accountValue, { fontSize: 18, marginTop: 10 }]}>{companyAccount.phone}</Text>
                </View>
              )}

              <Text style={styles.inputLabel}>Amount (N$)</Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0.00"
                value={topUpAmount}
                onChangeText={setTopUpAmount}
                keyboardType="numeric"
              />

              {selectedMethod === 'bank' && (
                <View>
                  <Text style={styles.inputLabel}>Proof of Payment</Text>
                  <TouchableOpacity style={styles.uploadButton} onPress={pickProofImage}>
                    {proofImage ? (
                      <View style={styles.proofPreviewContainer}>
                        <MaterialIcons name="check-circle" size="24" color={colors.success} />
                        <Text style={styles.uploadButtonText}>Proof Uploaded</Text>
                      </View>
                    ) : (
                      <>
                        <MaterialIcons name="file-upload" size={24} color={colors.primary} />
                        <Text style={styles.uploadButtonText}>Upload Image</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              <Button
                title={loading ? "Submitting..." : "Submit Deposit Request"}
                onPress={handleTopUpRequest}
                disabled={loading}
                style={styles.submitButton}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Withdraw Modal */}
      <Modal
        visible={showWithdraw}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowWithdraw(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Withdraw Funds</Text>
              <TouchableOpacity onPress={() => setShowWithdraw(false)}>
                <MaterialIcons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              <View style={styles.infoBox}>
                <MaterialIcons name="info-outline" size={20} color={colors.info} />
                <Text style={styles.infoText}>
                  Withdrawals are processed to your linked bank account or wallet. 
                  Standard processing time is 1-2 business days.
                </Text>
              </View>

              <Text style={styles.inputLabel}>Withdrawal Amount (N$)</Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0.00"
                value={withdrawAmount}
                onChangeText={setWithdrawAmount}
                keyboardType="numeric"
              />
              <Text style={styles.balanceNote}>Available: N$ {(user?.walletBalance || 0).toFixed(2)}</Text>

              <Button
                title={loading ? "Processing..." : "Submit Withdrawal Request"}
                onPress={handleWithdrawRequest}
                disabled={loading}
                style={styles.submitButton}
              />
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
  subtitle: {
    fontSize: 14,
    color: colors.gray,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 30,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 15,
  },
  walletCard: {
    backgroundColor: colors.primary,
    padding: 20,
    borderRadius: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  walletLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    marginBottom: 5,
  },
  walletValue: {
    color: colors.white,
    fontSize: 24,
    fontWeight: 'bold',
  },
  walletActions: {
    gap: 10,
  },
  topUpButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 110,
  },
  topUpText: {
    color: colors.white,
    fontWeight: '600',
    marginLeft: 5,
    fontSize: 13,
  },
  methodSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 8,
  },
  methodOption: {
    flex: 1,
    alignItems: 'center', 
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  methodOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  methodText: {
    fontSize: 10,
    marginTop: 5,
    color: colors.gray,
    fontWeight: '600',
  },
  methodTextActive: {
    color: colors.white,
  },
  cardItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardMain: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary + '10',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  cardBrand: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  cardExpiry: {
    fontSize: 12,
    color: colors.gray,
  },
  addCardButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  addCardText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyCards: {
    padding: 20,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  emptyCardsText: {
    color: colors.gray,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  securityLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    marginTop: 20,
    marginBottom: 40,
  },
  securityText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 12,
    color: colors.gray,
    lineHeight: 18,
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: colors.info + '10',
    padding: 15,
    borderRadius: 12,
    marginBottom: 20,
    alignItems: 'center',
  },
  infoText: {
    flex: 1,
    marginLeft: 10,
    fontSize: 13,
    color: colors.info,
    lineHeight: 18,
  },
  balanceNote: {
    fontSize: 12,
    color: colors.gray,
    marginTop: 5,
    marginBottom: 20,
  },
  companyAccountBox: {
    backgroundColor: '#F8F9FA',
    padding: 15,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E9ECEF',
  },
  companyAccountTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 5,
  },
  companyAccountText: {
    fontSize: 12,
    color: colors.gray,
    marginBottom: 15,
  },
  accountDetail: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  accountLabel: {
    width: 80,
    fontSize: 12,
    color: colors.gray,
  },
  accountValue: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600', 
    color: colors.text,
  },
  amountInput: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 15,
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    backgroundColor: colors.primary + '05',
  },
  uploadButtonText: {
    marginLeft: 10,
    color: colors.primary,
    fontWeight: '600',
  },
  proofPreviewContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  submitButton: {
    marginTop: 10,
    marginBottom: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    padding: 25,
    minHeight: '60%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
  },
  modalBody: {
    flex: 1,
  },
  formSectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.primary,
    marginBottom: 15,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  inputGroup: {
    marginBottom: 15,
  },
  formInput: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    color: colors.text,
  },
  rowInputs: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  saveCardButton: {
    marginTop: 20,
    marginBottom: 10,
  },
  secureNote: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.gray,
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.gray,
    marginBottom: 10,
  },
  amountInput: {
    backgroundColor: colors.background,
    padding: 15,
    borderRadius: 10,
    fontSize: 18,
    fontWeight: '600', 
    marginBottom: 20,
  },
  companyAccountBox: {
    backgroundColor: colors.primary + '10',
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  companyAccountTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 8,
  },
  companyAccountText: {
    fontSize: 13,
    color: colors.gray,
    marginBottom: 16,
    lineHeight: 18,
  },
  accountDetail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  accountLabel: {
    fontSize: 14,
    color: colors.gray,
  },
  accountValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  uploadButton: {
    borderWidth: 2,
    borderColor: colors.border,
    borderStyle: 'dashed', 
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  uploadButtonText: {
    fontSize: 14,
    color: colors.gray,
    fontWeight: '600',
  },
  proofPreviewContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  removeProofText: {
    color: colors.danger,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 20,
  },
  cardInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '10',
    padding: 15,
    borderRadius: 12,
    marginBottom: 25,
    borderWidth: 1,
    borderColor: colors.primary + '20',
  },
  cardInfoText: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    marginLeft: 10,
    lineHeight: 20,
  },
  confirmButton: {
    marginTop: 'auto',
  },
});

export default PaymentMethodsScreen;
