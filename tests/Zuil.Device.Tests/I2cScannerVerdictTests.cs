using Zuil.Core.Abstractions;
using Zuil.Core.Admin;
using Zuil.Core.Devices;
using Zuil.Device;

namespace Zuil.Device.Tests;

public class I2cScannerVerdictTests
{
    private static readonly I2cSoftwareProbe NoProbe = new(false, [], [], null, null);

    [Fact]
    public void Found_column_needs_no_swap()
    {
        var (verdict, swap) = I2cScanner.Verdict(
            1, [new I2cBusReport(1, [0x42], [0x42], null)], NoProbe, new I2cTarget(1, 0x42));

        Assert.False(swap);
        Assert.Contains("0x42", verdict);
    }

    [Fact]
    public void Only_the_swapped_software_probe_answering_means_swap_the_wires()
    {
        var probe = new I2cSoftwareProbe(true, [], [0x42], "1/1", null);
        var (verdict, swap) = I2cScanner.Verdict(
            1, [new I2cBusReport(1, [], [], null)], probe, null);

        Assert.True(swap);
        Assert.Contains("verwisseld", verdict);
    }

    [Fact]
    public void Nothing_anywhere_suggests_swapping()
    {
        var probe = new I2cSoftwareProbe(true, [], [], "1/1", null);
        var (_, swap) = I2cScanner.Verdict(1, [new I2cBusReport(1, [], [], null)], probe, null);

        Assert.True(swap);
    }

    [Fact]
    public void Something_answering_without_the_protocol_does_not_blame_the_wires()
    {
        var (_, swap) = I2cScanner.Verdict(
            1, [new I2cBusReport(1, [0x3C], [], null)], NoProbe, null);

        Assert.False(swap);
    }

    [Fact]
    public void No_bus_at_all_says_i2c_is_off()
    {
        var (verdict, _) = I2cScanner.Verdict(0, [], NoProbe, null);

        Assert.Contains("i2c staat uit", verdict);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(55)]
    [InlineData(100)]
    public void Piston_accepts_0_to_100(long position)
    {
        Assert.True(DeviceCatalogue.PistonPosition.TryBuild(
            new Dictionary<string, long> { ["position"] = position }, out var instruction, out _));
        Assert.Equal((byte)position, instruction.Payload.Span[0]);
        Assert.Equal(DeviceCommand.SetPosition, instruction.Command);
    }

    [Fact]
    public void Piston_refuses_above_100() =>
        Assert.False(DeviceCatalogue.PistonPosition.TryBuild(
            new Dictionary<string, long> { ["position"] = 101 }, out _, out _));

    [Theory]
    [InlineData("1234", true)]
    [InlineData("12345678", true)]
    [InlineData("123", false)]
    [InlineData("123456789", false)]
    [InlineData("12a4", false)]
    public void Pin_rules(string pin, bool valid) =>
        Assert.Equal(valid, AdminCredential.IsValidPin(pin));
}
