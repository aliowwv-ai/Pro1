const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Pool } = require('pg');
const express = require('express');

const app = express();
app.get('/', (req, res) => res.send('Bot is Live!'));
app.listen(process.env.PORT || 3000);

const TOKEN = "MTE1NTkyMDg0MDUyNTg5Mzc3Mw.GNOHeu.JlXsbRwtHkO7UhmyEClzZu6ehuP1JZ4QxtABYo";
const CLIENT_ID = "1155920840525893773";
const GUILD_ID = "1282713448698085386";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_settings (
      guild_id TEXT PRIMARY KEY,
      log_channel_id TEXT,
      blocked_words JSONB DEFAULT '[]',
      responses JSONB DEFAULT '{}'
    )
  `);
  console.log('✅ PostgreSQL Database Initialized');
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
  partials: [Partials.Message, Partials.Channel]
});

client.once("ready", async () => {
  await initDB();
  const commands = [
    new SlashCommandBuilder()
      .setName('add-word')
      .setDescription('إضافة كلمة لقائمة المنع')
      .addStringOption(o => o.setName('word').setDescription('الكلمة المحظورة').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    new SlashCommandBuilder()
      .setName('set-logs')
      .setDescription('تحديد روم اللوق للكلمات المحظورة')
      .addChannelOption(o => o.setName('channel').setDescription('اختر الروم').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('add-response')
      .setDescription('إضافة رد تلقائي')
      .addStringOption(o => o.setName('word').setRequired(true))
      .addStringOption(o => o.setName('reply').setRequired(true))
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('✅ Slash Commands Registered!');
  } catch (e) { console.error(e); }
});

async function getSettings(guildId) {
  const res = await pool.query('SELECT * FROM bot_settings WHERE guild_id = $1', [guildId]);
  if (res.rows.length === 0) {
    const newRow = await pool.query('INSERT INTO bot_settings (guild_id) VALUES ($1) RETURNING *', [guildId]);
    return newRow.rows[0];
  }
  return res.rows[0];
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guildId) return;
  const settings = await getSettings(message.guildId);

  // فحص الكلمات المحظورة
  const blockedWords = settings.blocked_words || [];
  const foundWord = blockedWords.find(word => message.content.toLowerCase().includes(word.toLowerCase()));

  if (foundWord) {
    try {
      await message.delete();
      
      if (settings.log_channel_id) {
        const logChannel = client.channels.cache.get(settings.log_channel_id);
        if (logChannel) {
          const embed = new EmbedBuilder()
            .setTitle("🚫 محاولة إرسال كلمة محظورة")
            .setColor(0xFF0000)
            .addFields(
              { name: "الشخص:", value: `${message.author} (${message.author.id})`, inline: true },
              { name: "الكلمة المكتشفة:", value: `||${foundWord}||`, inline: true },
              { name: "وقت الرسالة:", value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: false },
              { name: "محتوى الرسالة:", value: message.content || "محتوى غير نصي" }
            )
            .setTimestamp();
          logChannel.send({ embeds: [embed] });
        }
      }
    } catch (err) { console.error("Error handling blocked word:", err); }
    return;
  }

  // الردود التلقائية (اختياري)
  if (settings.responses && settings.responses[message.content]) {
    message.reply(settings.responses[message.content]);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const settings = await getSettings(interaction.guildId);

  if (interaction.commandName === "add-word") {
    const word = interaction.options.getString("word").toLowerCase();
    let words = settings.blocked_words || [];
    if (words.includes(word)) return interaction.reply("هذه الكلمة مضافة بالفعل.");
    words.push(word);
    await pool.query('UPDATE bot_settings SET blocked_words = $1 WHERE guild_id = $2', [JSON.stringify(words), interaction.guildId]);
    return interaction.reply(`✅ تم إضافة **${word}** لقائمة الكلمات المحظورة.`);
  }

  if (interaction.commandName === "set-logs") {
    const channel = interaction.options.getChannel("channel");
    await pool.query('UPDATE bot_settings SET log_channel_id = $1 WHERE guild_id = $2', [channel.id, interaction.guildId]);
    return interaction.reply(`✅ تم تحديد روم اللوق: ${channel}`);
  }

  if (interaction.commandName === "add-response") {
    const word = interaction.options.getString("word");
    const reply = interaction.options.getString("reply");
    let responses = settings.responses || {};
    responses[word] = reply;
    await pool.query('UPDATE bot_settings SET responses = $1 WHERE guild_id = $2', [JSON.stringify(responses), interaction.guildId]);
    return interaction.reply(`✅ تم حفظ الرد التلقائي لـ ${word}`);
  }
});

client.login(TOKEN);
            
