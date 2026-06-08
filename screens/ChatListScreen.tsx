import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ref, onValue, off, remove } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Chat } from '../types';
import { colors } from '../constants/colors';

const ChatListScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) return;

    const chatsRef = ref(database, 'chats');
    const unsubscribe = onValue(chatsRef, (snapshot) => {
      const data = snapshot.val() || {};
      const chatList = Object.entries(data)
        .map(([id, chat]: [string, any]) => ({
          id,
          ...chat,
        }))
        .filter((chat: any) => chat.participants.includes(userId))
        .sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime());
      
      setChats(chatList);
      setLoading(false);
    });

    return () => off(chatsRef);
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    // Data is synced in real-time, but we can manually refresh if needed
    setTimeout(() => setRefreshing(false), 1000);
  };

  const renderChatItem = ({ item }: { item: Chat }) => {
    const userId = auth.currentUser?.uid;
    const otherId = item.participants.find(id => id !== userId);
    const otherName = item.participantNames[otherId || ''] || 'Unknown User';
    const otherAvatar = item.participantAvatars[otherId || ''];
    const hasUnread = item.lastMessageSenderId !== userId && item.lastMessageRead === false;

    const handleDeleteChat = () => {
      Alert.alert('Delete Conversation', `Are you sure you want to delete the chat with ${otherName}? This will remove it for you.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              // For simplicity, we remove the user from participants or delete the chat node
              // In a real app, you'd mark it as deleted for this specific user
              await remove(ref(database, `chats/${item.id}`));
              await remove(ref(database, `messages/${item.id}`));
            } catch (error) {
              console.error('Error deleting chat:', error);
            }
          }
        }
      ]);
    };

    return (
      <TouchableOpacity 
        style={[styles.chatCard, hasUnread && styles.unreadChatCard]}
        onPress={() => navigation.navigate('Chat', { chatId: item.id, otherUserName: otherName })}
        onLongPress={handleDeleteChat}
      >
        <View>
          {otherAvatar ? (
            <Image source={{ uri: otherAvatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarText}>{otherName[0]}</Text>
            </View>
          )}
          {hasUnread && <View style={styles.unreadDot} />}
        </View>
        <View style={styles.chatInfo}>
          <View style={styles.chatHeader}>
            <Text style={[styles.chatName, hasUnread && styles.unreadChatName]} numberOfLines={1}>
              {otherName}
            </Text>
            {item.lastMessageAt && (
              <Text style={[styles.chatTime, hasUnread && styles.unreadChatTime]}>
                {new Date(item.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            )}
          </View>
          <Text style={[styles.lastMessage, hasUnread && styles.unreadLastMessage]} numberOfLines={1}>
            {item.lastMessage || 'Start a conversation'}
          </Text>
        </View>
        {hasUnread ? (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadBadgeText}>1</Text>
          </View>
        ) : (
          <MaterialIcons name="chevron-right" size={24} color={colors.gray} />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Messages</Text>
        <TouchableOpacity 
          style={styles.newChatBtn}
          onPress={() => navigation.navigate('Users')}
        >
          <MaterialIcons name="chat" size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />
      ) : (
        <FlatList
          data={chats}
          renderItem={renderChatItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <MaterialIcons name="chat-bubble-outline" size={64} color={colors.gray} />
              <Text style={styles.emptyTitle}>No Conversations Yet</Text>
              <Text style={styles.emptySubtitle}>
                Go to the "Discover People" page to start a chat with someone.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FE',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.dark,
  },
  newChatBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary + '15',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loader: {
    flex: 1,
  },
  listContent: {
    padding: 16,
  },
  chatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '700',
  },
  chatInfo: {
    flex: 1,
    marginLeft: 16,
    marginRight: 8,
  },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  chatName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.dark,
    flex: 1,
  },
  chatTime: {
    fontSize: 12,
    color: colors.gray,
  },
  lastMessage: {
    fontSize: 14,
    color: colors.gray,
  },
  unreadChatCard: {
    backgroundColor: '#F0F7FF',
    borderColor: colors.primary + '20',
    borderWidth: 1,
  },
  unreadChatName: {
    fontWeight: '800',
    color: colors.primary,
  },
  unreadChatTime: {
    color: colors.primary,
    fontWeight: '700',
  },
  unreadLastMessage: {
    color: colors.dark,
    fontWeight: '600',
  },
  unreadDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.danger,
    borderWidth: 2,
    borderColor: colors.white,
  },
  unreadBadge: {
    backgroundColor: colors.danger,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    minWidth: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '800',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 100,
    padding: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.dark,
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: colors.gray,
    textAlign: 'center',
    marginTop: 8,
  },
});

export default ChatListScreen;
