const { 
  Client, 
  GatewayIntentBits, 
  Partials, 
  SlashCommandBuilder, 
  Routes, 
  PermissionFlagsBits 
} = require('discord.js');
const { REST } = require('@discordjs/rest');
const fs = require('fs');
const express = require('express');

const app = express();
app.get('/', (req, res) => res.send('Bot is alive'));
const app = express();
app.get('/', (req, res) => res.send('Bot is alive'));
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🌍 Web server running on port ${PORT}`);
  console.log(`🔗 Your Railway URL will appear in the Networking tab`);
});

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

let data = {};
if (fs.existsSync("data.json")) {
  data = JSON.parse(fs.readFileSync("data.json"));
}

function saveData() {
  fs.writeFileSync("data.json", JSON.stringify(data, null, 2));
}

function ensureUser(id) {
  if (!data[id]) {
    data[id] = { balance: 0, level: 0, lastReaction: 0 };
  }
}

function checkLevelUp(userId) {
  const user = data[userId];
  const newLevel = Math.floor(user.balance / 100);
  if (newLevel > user.level) {
    user.level = newLevel;
  }
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName('resetcoins')
      .setDescription('Reset user coins')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('addcoins')
      .setDescription('Add coins to user')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });

  console.log("Slash commands registered");
});


// 💎 عملة من الريأكشن مع كولداون
client.on("messageReactionAdd", (reaction, user) => {
  if (user.bot) return;

  ensureUser(user.id);

  const now = Date.now();
  if (now - data[user.id].lastReaction < 10000) return; // 10 ثواني

  data[user.id].lastReaction = now;

  // 🎁 5% جائزة
  const random = Math.random();
  let earned = 1;

  if (random <= 0.05) {
    earned = 5;
  }

  data[user.id].balance += earned;
  checkLevelUp(user.id);
  saveData();
});


// 💬 أوامر عادية
client.on("messageCreate", (message) => {
  if (message.author.bot) return;

  ensureUser(message.author.id);

  if (message.content === "!c") {
    return message.reply(
      `💎 رصيدك: ${data[message.author.id].balance}\n👑 لفل: ${data[message.author.id].level}`
    );
  }

  if (message.content === "!top") {
    const sorted = Object.entries(data)
      .sort((a, b) => b[1].balance - a[1].balance)
      .slice(0, 10);

    let text = "🏆 Top 10:\n\n";
    sorted.forEach((u, i) => {
      text += `${i + 1}- <@${u[0]}> | 💎 ${u[1].balance} | 👑 ${u[1].level}\n`;
    });

    return message.reply(text);
  }

  if (message.content.startsWith("!t")) {
    const args = message.content.split(" ");
    const member = message.mentions.users.first();
    const amount = parseInt(args[2]);

    if (!member || isNaN(amount) || amount <= 0)
      return message.reply("الاستخدام: !t @user 100");

    ensureUser(member.id);

    if (data[message.author.id].balance < amount)
      return message.reply("رصيدك لا يكفي ❌");

    data[message.author.id].balance -= amount;
    data[member.id].balance += amount;
    checkLevelUp(member.id);
    saveData();

    return message.reply(`تم التحويل ✅`);
  }

  // 🛒 متجر
  if (message.content === "!shop") {
    return message.reply(
      "🛒 المتجر:\n1️⃣ VIP Role = 500 💎\nاكتب !buy 1 للشراء"
    );
  }

  if (message.content === "!buy 1") {
    if (data[message.author.id].balance < 500)
      return message.reply("ما معك كفاية 💎");

    data[message.author.id].balance -= 500;
    saveData();

    return message.reply("تم الشراء 🎉 (ضيف رول VIP يدويًا)");
  }
});


// ⚙️ أوامر الإدارة
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "resetcoins") {
    const user = interaction.options.getUser("user");
    ensureUser(user.id);

    data[user.id].balance = 0;
    data[user.id].level = 0;
    saveData();

    return interaction.reply(`تم تصفير ${user.username}`);
  }

  if (interaction.commandName === "addcoins") {
    const user = interaction.options.getUser("user");
    const amount = interaction.options.getInteger("amount");

    ensureUser(user.id);
    data[user.id].balance += amount;
    checkLevelUp(user.id);
    saveData();

    return interaction.reply(`تم إضافة ${amount} 💎`);
  }
});

client.login(TOKEN);
