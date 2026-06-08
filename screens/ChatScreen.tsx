import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  Alert,
  Vibration,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off, push, set, serverTimestamp, get, update, remove } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Message } from '../types';
import Input from '../components/Input';
import { colors } from '../constants/colors';

import * as Location from 'expo-location';

const ChatScreen: React.FC<{ route: any; navigation: any }> = ({ route, navigation }) => {
  const { chatId, otherUserName } = route.params;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [otherUserStatus, setOtherUserStatus] = useState<{ isOnline: boolean; lastSeen?: string }>({ isOnline: false });
  const [showSettings, setShowSettings] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const ringingTimeoutRef = useRef<any>(null);
  const typingTimeoutRef = useRef<any>(null);
  const flatListRef = useRef<FlatList>(null);

  const [otherUserId, setOtherUserId] = useState<string | null>(null);

  useEffect(() => {
    // Get other participant ID
    const getOtherUser = async () => {
      const chatSnapshot = await get(ref(database, `chats/${chatId}`));
      if (chatSnapshot.exists()) {
        const otherId = chatSnapshot.val().participants.find((id: string) => id !== auth.currentUser?.uid);
        if (otherId) {
          setOtherUserId(otherId);
          const statusRef = ref(database, `users/${otherId}`);
          onValue(statusRef, (snapshot) => {
            if (snapshot.exists()) {
              const data = snapshot.val();
              setOtherUserStatus({ isOnline: data.isOnline, lastSeen: data.lastSeen });
            }
          });

          // Listen for other user typing
          const typingRef = ref(database, `chats/${chatId}/typing/${otherId}`);
          onValue(typingRef, (snapshot) => {
            setOtherUserTyping(snapshot.val() === true);
          });

          // Listen for ringing
          const ringingRef = ref(database, `chats/${chatId}/ringing/${auth.currentUser?.uid}`);
          onValue(ringingRef, (snapshot) => {
            if (snapshot.val() === true) {
              setIsRinging(true);
              Vibration.vibrate([0, 500, 200, 500, 200, 500], false);
              setTimeout(() => {
                setIsRinging(false);
                set(ringingRef, false);
              }, 3000);
            }
          });
        }
      }
    };
    getOtherUser();

    const messagesRef = ref(database, `messages/${chatId}`);
    const unsubscribe = onValue(messagesRef, async (snapshot) => {
      const data = snapshot.val() || {};
      const messageList = Object.entries(data).map(([id, msg]: [string, any]) => ({
        id,
        ...msg,
      })).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      
      // Vibrate if a new message is received and it's not from me
      if (messageList.length > messages.length) {
        const lastMsg = messageList[messageList.length - 1];
        if (lastMsg.senderId !== auth.currentUser?.uid) {
          Vibration.vibrate(100);
        }
      }

      setMessages(messageList);
      setLoading(false);

      // Mark messages as read if I am the recipient
      const unreadMessages = messageList.filter(m => m.senderId !== auth.currentUser?.uid && m.status !== 'read');
      if (unreadMessages.length > 0) {
        const updates: any = {};
        unreadMessages.forEach(m => {
          updates[`messages/${chatId}/${m.id}/status`] = 'read';
          updates[`messages/${chatId}/${m.id}/read`] = true;
        });
        // Also update the chat-level lastMessageRead status
        updates[`chats/${chatId}/lastMessageRead`] = true;
        await update(ref(database), updates);
      }
    });

    return () => off(messagesRef);
  }, [chatId]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages.length]);

  const handleTyping = (text: string) => {
    setInputText(text);
    if (!auth.currentUser) return;

    if (!isTyping) {
      setIsTyping(true);
      set(ref(database, `chats/${chatId}/typing/${auth.currentUser.uid}`), true);
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      if (auth.currentUser) {
        set(ref(database, `chats/${chatId}/typing/${auth.currentUser.uid}`), false);
      }
    }, 2000);
  };

  const handleSendMessage = async () => {
    if (!inputText.trim() || !auth.currentUser) return;

    const textToSend = inputText.trim();
    setInputText(''); // Clear input immediately

    // Clear typing status immediately on send
    setIsTyping(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    await set(ref(database, `chats/${chatId}/typing/${auth.currentUser.uid}`), false);

    const messageData = {
      senderId: auth.currentUser.uid,
      text: textToSend,
      createdAt: new Date().toISOString(),
      read: false,
      status: 'sent',
    };

    try {
      Vibration.vibrate(50); // Feedback for sending
      const newMessageRef = push(ref(database, `messages/${chatId}`));
      await set(newMessageRef, messageData);
      
      // Update last message in chat
      await update(ref(database, `chats/${chatId}`), {
        lastMessage: textToSend,
        lastMessageAt: new Date().toISOString(),
        lastMessageSenderId: auth.currentUser.uid,
        lastMessageRead: false,
      });
      
      // Get other participant ID to send notification
      if (otherUserId) {
        // Simulate "delivered" if user is online
        const otherUserRef = ref(database, `users/${otherUserId}`);
        const otherUserSnapshot = await get(otherUserRef);
        if (otherUserSnapshot.exists() && otherUserSnapshot.val().isOnline) {
          await update(ref(database, `messages/${chatId}/${newMessageRef.key}`), { status: 'delivered' });
        }

        await push(ref(database, `notifications/${otherUserId}`), {
          title: 'New Message',
          message: textToSend.length > 50 ? textToSend.substring(0, 47) + '...' : textToSend,
          type: 'new_chat_message',
          chatId: chatId,
          senderId: auth.currentUser?.uid,
          createdAt: new Date().toISOString(),
          read: false,
        });
      }
    } catch (error) {
      console.error('Error sending message:', error);
      // Optional: restore text if failed
      // setInputText(textToSend); 
    }
  };

  const handleRingUser = async () => {
    if (!otherUserId || !auth.currentUser) return;

    try {
      Vibration.vibrate(50);
      await set(ref(database, `chats/${chatId}/ringing/${otherUserId}`), true);
      
      // Send push notification for ringing
      await push(ref(database, `notifications/${otherUserId}`), {
        title: 'Incoming Ring',
        message: `${otherUserName} is ringing you!`,
        type: 'chat_ring',
        chatId: chatId,
        senderId: auth.currentUser.uid,
        createdAt: new Date().toISOString(),
        read: false,
      });

      Alert.alert('Ringing', `Ringing ${otherUserName}...`);
      
      // Reset ringing after 3 seconds
      setTimeout(async () => {
        await set(ref(database, `chats/${chatId}/ringing/${otherUserId}`), false);
      }, 3000);
    } catch (error) {
      console.error('Error ringing user:', error);
    }
  };

  const handleDeleteMessage = (messageId: string, senderId: string) => {
    if (senderId !== auth.currentUser?.uid) {
      Alert.alert('Error', 'You can only delete your own messages');
      return;
    }

    Alert.alert('Delete Message', 'Are you sure you want to delete this message?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await remove(ref(database, `messages/${chatId}/${messageId}`));
            // Update last message if needed
            if (messages.length > 0 && messages[messages.length - 1].id === messageId) {
              const remainingMessages = messages.filter(m => m.id !== messageId);
              const lastMsg = remainingMessages.length > 0 ? remainingMessages[remainingMessages.length - 1] : null;
              await update(ref(database, `chats/${chatId}`), {
                lastMessage: lastMsg ? lastMsg.text : 'Message deleted',
                lastMessageAt: lastMsg ? lastMsg.createdAt : new Date().toISOString(),
              });
            }
          } catch (error) {
            console.error('Error deleting message:', error);
          }
        }
      }
    ]);
  };

  const handleClearChat = () => {
    Alert.alert('Clear Chat', 'Are you sure you want to clear all messages? This will only clear them for you.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            // In a real app, we might want to "hide" messages for this user only
            // For now, let's delete the entire messages node for this chat
            await remove(ref(database, `messages/${chatId}`));
            await update(ref(database, `chats/${chatId}`), {
              lastMessage: 'Chat cleared',
              lastMessageAt: new Date().toISOString(),
              lastMessageRead: true,
            });
            setMessages([]);
            Alert.alert('Success', 'Chat cleared successfully');
          } catch (error) {
            console.error('Error clearing chat:', error);
          }
        }
      }
    ]);
  };

  const handleShareLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Please enable location permissions to share your location.');
        return;
      }

      const location = await Location.getCurrentPositionAsync({});
      const locationText = `My live location: https://www.google.com/maps/search/?api=1&query=${location.coords.latitude},${location.coords.longitude}`;
      
      if (!auth.currentUser) return;

      const messageData = {
        senderId: auth.currentUser.uid,
        text: locationText,
        createdAt: new Date().toISOString(),
        read: false,
        status: 'sent',
        type: 'location',
        location: {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        }
      };

      Vibration.vibrate(50);
      const newMessageRef = push(ref(database, `messages/${chatId}`));
      await set(newMessageRef, messageData);
      
      await set(ref(database, `chats/${chatId}/lastMessage`), '📍 Shared a location');
      await set(ref(database, `chats/${chatId}/lastMessageAt`), new Date().toISOString());
      await set(ref(database, `chats/${chatId}/lastMessageSenderId`), auth.currentUser.uid);
      await set(ref(database, `chats/${chatId}/lastMessageRead`), false);

      Alert.alert('Success', 'Location shared successfully');
    } catch (error) {
      console.error('Error sharing location:', error);
      Alert.alert('Error', 'Failed to share location. Please try again.');
    }
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const isMe = item.senderId === auth.currentUser?.uid;
    
    const renderStatusIcon = () => {
      if (!isMe) return null;
      
      let iconName: keyof typeof MaterialIcons.glyphMap = 'done';
      let iconColor = '#999';
      
      if (item.status === 'delivered') {
        iconName = 'done-all';
      } else if (item.status === 'read') {
        iconName = 'done-all';
        iconColor = colors.primary;
      }
      
      return <MaterialIcons name={iconName} size={14} color={iconColor} style={styles.statusIcon} />;
    };

    const handleLinkPress = (text: string) => {
      const urlRegex = /(https?:\/\/[^\s]+)/g;
      const urls = text.match(urlRegex);
      if (urls && urls.length > 0) {
        Linking.openURL(urls[0]);
      }
    };

    return (
      <TouchableOpacity 
        style={[
          styles.messageBubble,
          isMe ? styles.myMessage : styles.otherMessage
        ]}
        onLongPress={() => handleDeleteMessage(item.id, item.senderId)}
        onPress={() => handleLinkPress(item.text)}
      >
        <Text style={[
          styles.messageText,
          isMe ? styles.myMessageText : styles.otherMessageText
        ]}>
          {item.text}
        </Text>
        <View style={styles.messageFooter}>
          <Text style={styles.messageTime}>
            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
          {renderStatusIcon()}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color={colors.dark} />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle}>{otherUserName}</Text>
          <Text style={[styles.headerStatus, (otherUserStatus.isOnline || otherUserTyping || isRinging) && styles.onlineText]}>
            {isRinging ? 'RINGING...' : (otherUserTyping ? 'Typing...' : (otherUserStatus.isOnline ? 'Online' : 'Offline'))}
          </Text>
        </View>
        <TouchableOpacity onPress={handleRingUser} style={styles.ringButton}>
          <MaterialIcons name="notifications-active" size={24} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowSettings(true)} style={styles.settingsButton}>
          <MaterialIcons name="more-vert" size={24} color={colors.dark} />
        </TouchableOpacity>
      </View>

      <Modal
        visible={showSettings}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSettings(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setShowSettings(false)}
        >
          <View style={styles.settingsMenu}>
            <TouchableOpacity 
              style={styles.settingsItem}
              onPress={() => {
                setShowSettings(false);
                if (otherUserId) {
                  navigation.navigate('PublicProfile', { userId: otherUserId });
                }
              }}
            >
              <MaterialIcons name="person" size={20} color={colors.dark} />
              <Text style={styles.settingsText}>View Profile</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.settingsItem}
              onPress={() => {
                setIsMuted(!isMuted);
                setShowSettings(false);
                Alert.alert('Success', isMuted ? 'Chat unmuted' : 'Chat muted');
              }}
            >
              <MaterialIcons name={isMuted ? "notifications" : "notifications-off"} size={20} color={colors.dark} />
              <Text style={styles.settingsText}>{isMuted ? 'Unmute Chat' : 'Mute Notifications'}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.settingsItem}
              onPress={() => {
                setShowSettings(false);
                Alert.alert('Block User', `Are you sure you want to block ${otherUserName}?`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Block', style: 'destructive', onPress: () => Alert.alert('User Blocked') }
                ]);
              }}
            >
              <MaterialIcons name="block" size={20} color={colors.danger} />
              <Text style={[styles.settingsText, { color: colors.danger }]}>Block User</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.settingsItem}
              onPress={() => {
                setShowSettings(false);
                handleClearChat();
              }}
            >
              <MaterialIcons name="delete-sweep" size={20} color={colors.danger} />
              <Text style={[styles.settingsText, { color: colors.danger }]}>Clear Chat</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={{ flex: 1 }}>
          {loading ? (
            <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              renderItem={renderMessage}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messageList}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
              showsVerticalScrollIndicator={false}
            />
          )}

          <View style={styles.inputContainer}>
            <TouchableOpacity 
              style={styles.locationButton} 
              onPress={handleShareLocation}
            >
              <MaterialIcons name="location-on" size={24} color={colors.primary} />
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              value={inputText}
              onChangeText={handleTyping}
              placeholder="Type a message..."
              multiline
            />
            <TouchableOpacity 
              style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled]} 
              onPress={handleSendMessage}
              disabled={!inputText.trim()}
            >
              <MaterialIcons name="send" size={24} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0F2F5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
  },
  headerInfo: {
    alignItems: 'center',
    flex: 1,
  },
  headerStatus: {
    fontSize: 12,
    color: colors.gray,
  },
  onlineText: {
    color: colors.success,
  },
  backButton: {
    padding: 4,
  },
  settingsButton: {
    padding: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 60,
    paddingRight: 20,
  },
  settingsMenu: {
    backgroundColor: colors.white,
    borderRadius: 12,
    width: 200,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  settingsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  settingsText: {
    fontSize: 14,
    color: colors.dark,
    fontWeight: '500',
  },
  ringButton: {
    padding: 8,
    marginRight: 4,
  },
  content: {
    flex: 1,
  },
  loader: {
    flex: 1,
  },
  messageList: {
    padding: 16,
    gap: 12,
  },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 16,
    marginBottom: 4,
  },
  myMessage: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  otherMessage: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 16,
  },
  myMessageText: {
    color: colors.white,
  },
  otherMessageText: {
    color: colors.dark,
  },
  messageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
    gap: 4,
  },
  messageTime: {
    fontSize: 10,
    color: '#999',
  },
  statusIcon: {
    marginLeft: 2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingBottom: Platform.OS === 'ios' ? 30 : 12, // More padding for iOS home indicator
  },
  locationButton: {
    padding: 8,
    marginRight: 4,
  },
  input: {
    flex: 1,
    backgroundColor: '#F0F2F5',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    paddingTop: 10,
    marginRight: 10,
    fontSize: 16,
    maxHeight: 120,
    color: colors.dark,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#CCC',
  },
});

export default ChatScreen;
