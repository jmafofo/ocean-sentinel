import React, { useState, useCallback, useEffect } from 'react';
import { askToConnect } from './chatShared';
import { t, dirIcon } from '../i18n';
import {
  View, Text, TouchableOpacity, StyleSheet, Image, ScrollView,
  TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import {
  likePost, unlikePost, fetchPostComments, addPostComment, reportContent, blockUser, fetchBlockedIds, openDirectChat,
} from '../services/api';

const C = {
  bg: '#050e1f',
  surface: '#0a1628',
  card: '#0d1f3c',
  border: '#12305a',
  accent: '#00d4aa',
  blue: '#4fc3f7',
  amber: '#ffb74d',
  text: '#ddeeff',
  sub: '#6a9fc0',
  dim: '#2a4a6a',
};

function formatTimeAgo(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diff = Math.floor((now - date) / 1000);
  if (diff < 60) return t('time.just_now');
  if (diff < 3600) return t('time.minutes', { n: Math.floor(diff / 60) });
  if (diff < 86400) return t('time.hours', { n: Math.floor(diff / 3600) });
  if (diff < 604800) return t('time.days', { n: Math.floor(diff / 86400) });
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function Avatar({ uri, name, size = 36 }) {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
      />
    );
  }
  const initials = name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() ?? '?';
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.4 }]}>{initials}</Text>
    </View>
  );
}

const REPORT_REASONS = [
  { key: 'report.reason_spam', category: 'spam' },
  { key: 'report.reason_abuse', category: 'abuse' },
  { key: 'report.reason_false', category: 'misinformation' },
  { key: 'report.reason_other', category: 'other' },
];

/** Ask why, then send the report. Apple guideline 1.2. */
function askReport(targetType, targetId) {
  Alert.alert(t('report.title'), t('report.why'), [
    ...REPORT_REASONS.map(r => ({
      text: t(r.key),
      onPress: async () => {
        try {
          const res = await reportContent(targetType, targetId, r.category);
          Alert.alert(t('report.thanks_title'), res.already ? t('report.already') : t('report.will_review'));
        } catch (err) {
          Alert.alert(t('report.not_sent'), err.message);
        }
      },
    })),
    { text: t('common.cancel'), style: 'cancel' },
  ]);
}

export default function PostDetailScreen({ route, navigation }) {
  const { post } = route.params ?? {};
  const [liked, setLiked] = useState(post?.has_liked ?? false);
  const [likesCount, setLikesCount] = useState(post?.likes_count ?? 0);
  const [comments, setComments] = useState([]);
  const [blocked, setBlocked] = useState([]);
  useEffect(() => { fetchBlockedIds().then(setBlocked).catch(() => {}); }, []);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [sending, setSending] = useState(false);

  const loadComments = useCallback(async () => {
    if (!post?.id) return;
    try {
      const data = await fetchPostComments(post.id);
      setComments(data.comments ?? []);
    } catch (err) {
      console.error('Failed to load comments:', err);
    } finally {
      setLoadingComments(false);
    }
  }, [post?.id]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  const handleLike = async () => {
    if (!post?.id) return;
    try {
      if (liked) {
        await unlikePost(post.id);
        setLiked(false);
        setLikesCount(c => Math.max(0, c - 1));
      } else {
        await likePost(post.id);
        setLiked(true);
        setLikesCount(c => c + 1);
      }
    } catch (err) {
      console.error('Like error:', err);
    }
  };

  const handleSendComment = async () => {
    if (!post?.id || !commentText.trim()) return;
    setSending(true);
    try {
      await addPostComment(post.id, commentText.trim());
      setCommentText('');
      await loadComments();
    } catch (err) {
      console.error('Comment error:', err);
    } finally {
      setSending(false);
    }
  };

  const media = post?.media ?? [];
  const images = media.filter(m => m.media_type === 'image');

  const name = (p) => p?.display_name ?? p?.username ?? t('block.this_member');
  const askBlock = (userId, who, after) => {
    if (!userId) return;
    Alert.alert(t('block.confirm_title', { name: who }), t('block.confirm_body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('block.block'), style: 'destructive',
        onPress: async () => {
          try { await blockUser(userId); setBlocked(b => [...b, userId]); after?.(); }
          catch (err) { Alert.alert(t('block.failed'), err.message); }
        },
      },
    ]);
  };
  const postMenu = () => Alert.alert(t('post.menu_title'), undefined, [
    { text: t('post.report_post'), onPress: () => askReport('post', post.id) },
    ...(post?.user_id ? [{ text: t('chat.message_person', { name: name(post.profile) }), onPress: async () => {
      try {
        const id = await openDirectChat({ userId: post.user_id });
        navigation.navigate('Chat', { id, title: name(post.profile), type: 'dm', otherUserId: post.user_id });
      } catch (err) {
        // Anglers chat once both have accepted a connection.
        if (err.code === 'not_connected' && err.connection === 'none') askToConnect({ id: post.user_id, display_name: name(post.profile) });
        else if (err.code === 'not_connected' && err.connection === 'requested') Alert.alert(t('conn.sent_title'), t('conn.sent', { name: name(post.profile) }));
        else if (err.code === 'not_connected' && err.connection === 'asked') navigation.navigate('Messages');
        else Alert.alert(t('chat.cannot_message'), err.message);
      }
    } }] : []),
    ...(post?.user_id ? [{ text: t('block.named', { name: name(post.profile) }), style: 'destructive', onPress: () => askBlock(post.user_id, name(post.profile), () => navigation.goBack()) }] : []),
    { text: t('common.cancel'), style: 'cancel' },
  ]);
  const commentMenu = (c) => Alert.alert(t('post.comment_menu_title'), undefined, [
    { text: t('post.report_comment'), onPress: () => askReport('post_comment', c.id) },
    ...(c.user_id ? [{ text: t('block.named', { name: name(c.profiles) }), style: 'destructive', onPress: () => askBlock(c.user_id, name(c.profiles)) }] : []),
    { text: t('common.cancel'), style: 'cancel' },
  ]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name={dirIcon('arrow-back')} size={20} color={C.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('post.header')}</Text>
          <TouchableOpacity onPress={postMenu} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t('post.report_or_block')}>
            <Ionicons name="ellipsis-horizontal" size={20} color={C.text} />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false}>
          {/* Author */}
          <View style={styles.authorRow}>
            <Avatar
              uri={post?.profile?.avatar_url}
              name={post?.profile?.display_name ?? post?.profile?.username}
              size={40}
            />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={styles.authorName}>
                {post?.profile?.display_name ?? post?.profile?.username ?? t('common.angler')}
              </Text>
              <Text style={styles.authorTime}>{formatTimeAgo(post?.created_at)}</Text>
            </View>
          </View>

          {/* Caption */}
          {post?.caption && (
            <Text style={styles.caption}>{post.caption}</Text>
          )}

          {/* Images */}
          {images.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imageScroll}>
              {images.map((img, idx) => (
                <Image key={idx} source={{ uri: img.media_url }} style={styles.detailImage} />
              ))}
            </ScrollView>
          )}

          {/* Actions */}
          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={handleLike}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={22} color={liked ? '#ef5350' : C.accent} />
              <Text style={[styles.actionText, { color: liked ? '#ef5350' : C.accent }]}>{likesCount}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn}>
              <Ionicons name="chatbubble-outline" size={20} color={C.blue} />
              <Text style={[styles.actionText, { color: C.blue }]}>{comments.length}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.actionBtn, { marginLeft: 'auto' }]}>
              <Ionicons name="share-outline" size={20} color={C.sub} />
            </TouchableOpacity>
          </View>

          {/* Comments */}
          <View style={styles.commentsSection}>
            <Text style={styles.commentsTitle}>{t('post.comments_title')}</Text>
            {loadingComments ? (
              <ActivityIndicator color={C.accent} style={{ marginVertical: 20 }} />
            ) : comments.length === 0 ? (
              <Text style={styles.noComments}>{t('post.no_comments')}</Text>
            ) : (
              comments.filter(c => !blocked.includes(c.user_id)).map(c => (
                <TouchableOpacity key={c.id} style={styles.commentRow} onLongPress={() => commentMenu(c)} activeOpacity={0.8} accessibilityHint={t('post.long_press_hint')}>
                  <Avatar uri={c.profiles?.avatar_url} name={c.profiles?.display_name ?? c.profiles?.username} size={28} />
                  <View style={styles.commentBubble}>
                    <Text style={styles.commentAuthor}>{c.profiles?.display_name ?? c.profiles?.username ?? t('common.angler')}</Text>
                    <Text style={styles.commentBody}>{c.body}</Text>
                    <Text style={styles.commentTime}>{formatTimeAgo(c.created_at)}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
            <View style={{ height: 20 }} />
          </View>
        </ScrollView>

        {/* Comment input */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            placeholder={t('post.add_comment')}
            placeholderTextColor={C.dim}
            value={commentText}
            onChangeText={setCommentText}
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, { opacity: commentText.trim() && !sending ? 1 : 0.4 }]}
            onPress={handleSendComment}
            disabled={!commentText.trim() || sending}
          >
            <Ionicons name="send" size={18} color={C.bg} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  backBtn: {
    width: 38, height: 38,
    borderRadius: 10,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '800', letterSpacing: 1.5 },

  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  avatar: { backgroundColor: C.surface },
  avatarFallback: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: C.accent, fontWeight: '800' },
  authorName: { color: C.text, fontSize: 15, fontWeight: '700' },
  authorTime: { color: C.sub, fontSize: 11, marginTop: 1 },

  caption: {
    color: C.text,
    fontSize: 15,
    lineHeight: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  imageScroll: { marginLeft: 16, marginTop: 4 },
  detailImage: {
    width: 280,
    height: 200,
    borderRadius: 12,
    marginRight: 10,
    backgroundColor: C.surface,
  },

  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    marginTop: 4,
  },
  actionBtn: { flexDirection: 'row', alignItems: 'center', marginRight: 20 },
  actionText: { fontSize: 13, fontWeight: '700', marginLeft: 5 },

  commentsSection: { paddingHorizontal: 16, paddingTop: 16 },
  commentsTitle: {
    color: C.accent,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 12,
  },
  noComments: { color: C.sub, fontSize: 13, fontStyle: 'italic', marginVertical: 8 },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  commentBubble: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 12,
    padding: 10,
    marginLeft: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  commentAuthor: { color: C.text, fontSize: 13, fontWeight: '700', marginBottom: 2 },
  commentBody: { color: C.sub, fontSize: 13, lineHeight: 18 },
  commentTime: { color: C.dim, fontSize: 10, marginTop: 4 },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.surface,
  },
  input: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: C.text,
    fontSize: 14,
    borderWidth: 1,
    borderColor: C.border,
    maxHeight: 100,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
});
